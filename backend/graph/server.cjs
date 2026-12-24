"use strict";
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const { hash } = require("./model.cjs");
const home = path.resolve(
  process.env.GRAPH_HOME || path.join(__dirname, ".runtime"),
);
fs.mkdirSync(home, { mode: 0o700, recursive: true });
const source = require("./inputs.cjs").source(home),
  store = require("./store.cjs").open();
const port = Number(process.env.GRAPH_PORT || 8796),
  host = "127.0.0.1:" + port,
  origin = "http://" + host;
const secret = () => randomBytes(32).toString("hex");
const keyFile = path.join(home, "ingest.key");
if (!fs.existsSync(keyFile))
  fs.writeFileSync(keyFile, secret(), { flag: "wx", mode: 0o600 });
const key = fs.readFileSync(keyFile, "utf8").trim(),
  view = secret();
if (key.length < 40) throw Error("Invalid ingestion key");
const same = (a, b) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const readerFile = path.join(home, "reader.key");
if (!fs.existsSync(readerFile))
  fs.writeFileSync(readerFile, secret(), { flag: "wx", mode: 0o600 });
const reader = fs.readFileSync(readerFile, "utf8").trim();
if (reader.length < 40) throw Error("Invalid reader key");
const subscribers = new Set();
let prior = "";
let state = { status: "connecting", nodes: [], edges: [], scope: store.scope },
  busy = false,
  ready = false,
  lastSent = 0;
function notify(res) {
  res.write("id: " + state.tag + "\ndata: " + JSON.stringify(state) + "\n\n");
}
async function tick() {
  if (busy) return;
  busy = true;
  try {
    if (!ready) {
      await store.setup();
      ready = true;
    }
    const { rows, sources, limited, skipped } = source.read();
    if (Object.values(sources).includes("unavailable"))
      throw Error("Source unavailable");
    const data = await store.sync(rows);
    state = {
      ...data,
      sources,
      limited,
      skipped,
      scope: store.scope,
      readAt: Date.now(),
      status: "connected",
    };
  } catch (e) {
    ready = false;
    const reason =
      e.message === "Source unavailable"
        ? "Source unavailable"
        : "Neo4j unavailable";
    if (reason !== state.reason) console.warn(reason, e.code || e.name);
    state = { ...state, status: "stale", reason };
  } finally {
    busy = false;
    const tag = hash(
      state.revision,
      state.status,
      state.reason,
      state.skipped,
      state.limited,
      state.sources,
    );
    if (lastSent === 0 || tag !== prior || Date.now() - lastSent >= 10000) {
      prior = tag;
      state.tag = tag;
      lastSent = Date.now();
      for (const r of subscribers) if (r.writableLength < 500000) notify(r);
    }
  }
}
async function check() {
  const trace_id = randomBytes(16).toString("hex"),
    span_id = randomBytes(8).toString("hex");
  const start = performance.now();
  let code;
  try {
    await store.probe();
  } catch (e) {
    code = /^[\w.]{1,70}$/.test(e.code || "") ? e.code : "DriverError";
  }
  const ms = Math.round((performance.now() - start) * 100) / 100;
  const base = {
    service: "ddops-graph",
    trace_id,
    observed_at: new Date().toISOString(),
    server: "local-node",
  };
  const observations = [
    {
      signal: "trace",
      span_id,
      group: "graph.check",
      method: "POST",
      status: code ? 503 : 200,
      ms,
    },
    { signal: "db", db: "Neo4j", ms, code },
    {
      signal: "code",
      revision: hash(fs.readFileSync(__filename, "utf8")),
      symbol: "server.check",
    },
    { signal: "metric", metric: "neo4j.read", value: ms, unit: "ms" },
    {
      signal: "log",
      event: code ? "neo4j.read.failed" : "neo4j.read.finished",
      level: code ? "ERROR" : "INFO",
    },
  ];
  source.add(
    observations.map((x, i) => ({ ...base, ...x, id: trace_id + "-" + i })),
  );
  tick();
  return { trace_id, ms, code };
}
function context(id) {
  const node = state.nodes.find((n) => n.id === id);
  if (!node) return;
  const ids = new Set([id]),
    links = [];
  for (let d = 0; d < 3; d++) {
    const current = new Set(ids);
    for (const e of state.edges)
      if (
        (current.has(e.a) || current.has(e.b)) &&
        !links.includes(e) &&
        links.length < 24 &&
        ids.size < 20
      ) {
        links.push(e);
        ids.add(e.a);
        ids.add(e.b);
      }
  }
  return {
    status: state.status,
    revision: state.revision,
    focus: id,
    nodes: state.nodes.filter((n) => ids.has(n.id)),
    edges: links,
  };
}
const server = http.createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  function json(status, obj) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(obj));
  }
  if (
    req.headers.host !== host ||
    (req.headers.origin && req.headers.origin !== origin)
  )
    return json(403, { error: "Local only" });
  const url = new URL(req.url, origin),
    route = url.pathname;
  try {
    const files = {
      "/": ["index.html", "text/html; charset=utf-8"],
      "/app.js": ["app.js", "text/javascript"],
      "/style.css": ["style.css", "text/css"],
    };
    if (Object.hasOwn(files, route) && req.method === "GET") {
      const [file, mime] = files[route],
        data = fs.readFileSync(path.join(__dirname, "public", file));
      res.writeHead(200, { "Content-Type": mime });
      return res.end(data);
    }
    const token = req.headers.authorization || "";
    const backend = same(token, "Bearer " + key);
    if (
      !backend &&
      !same(token, "Bearer " + view) &&
      !(req.method === "GET" && same(token, "Bearer " + reader))
    )
      return json(401, {
        error: "Use the private link from the server terminal.",
      });
    if (route === "/api/events" && req.method === "POST") {
      if (!backend || req.headers.origin)
        return json(403, { error: "Server-only" });
      let bytes = 0;
      const parts = [];
      for await (const b of req) {
        bytes += b.length;
        if (bytes > 65536) return json(413, { error: "Batch too large" });
        parts.push(b);
      }
      const payload = JSON.parse(Buffer.concat(parts).toString());
      if (!Array.isArray(payload) || !payload.length || payload.length > 100)
        return json(422, { error: "Use 1–100 events" });
      const refs = source.add(payload);
      tick();
      return json(202, { refs });
    }
    if (route === "/api/check" && req.method === "POST") {
      const result = await check();
      return json(result.code ? 503 : 200, result);
    }
    if (req.method !== "GET") return json(405, { error: "Method unavailable" });
    if (route === "/api/graph") return json(200, state);
    if (route === "/api/context") {
      const g = context(url.searchParams.get("id"));
      return json(g ? 200 : 404, g || { error: "Unknown node" });
    }
    if (route === "/api/stream") {
      if (subscribers.size >= 12)
        return json(429, { error: "Too many viewers" });
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "X-Accel-Buffering": "no",
      });
      subscribers.add(res);
      notify(res);
      res.on("close", () => subscribers.delete(res));
      return;
    }
    return json(404, { error: "Unknown route" });
  } catch (e) {
    json(e.message === "conflict" ? 409 : 422, {
      error: "Rejected event or request",
    });
  }
});
server.listen(port, "127.0.0.1", () => {
  console.log("Private graph URL (keep local) " + origin + "/#" + view);
  tick();
  setInterval(tick, 2000).unref();
});
async function stop() {
  for (const r of subscribers) r.end();
  server.close();
  await store.close();
  source.close();
  process.exit(0);
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
