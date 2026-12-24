"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { connect } = require("./connector.cjs");
const { createFedEx } = require("./fedex.cjs");
// The standalone reference page has no carrier privileges.
const fc = createFedEx({});
const nonce = randomBytes(20).toString("hex");
const html = fs
  .readFileSync(path.join(__dirname, "index.html"), "utf8")
  .replaceAll("NONCE_PLACEHOLDER", nonce);
async function main() {
  const client = await connect();
  let host;
  const app = http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'nonce-" +
        nonce +
        "'; style-src 'nonce-" +
        nonce +
        "'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    const json = (code, data) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== "http://" + host)
    )
      return json(403, { error: "Local access only" });
    try {
      if (req.method === "GET") {
        if (req.url === "/") {
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          return res.end(html);
        }
        if (req.url === "/api/health")
          return json(200, {
            time: new Date().toISOString(),
            uptime: process.uptime(),
          });
        if (req.url === "/__ddops/overview")
          return json(200, { ...(await client.overview()), fedex: fc.state() });
        if (req.url === "/favicon.ico") {
          res.writeHead(204);
          return res.end();
        }
      }
      if (
        req.method === "POST" &&
        req.headers["x-ddops-local"] === nonce &&
        req.headers.origin === "http://" + host
      ) {
        if (["/api/fedex/on", "/api/fedex/off"].includes(req.url)) {
          const ok = fc.toggle(req.url.endsWith("/on"));
          return json(ok ? 200 : 409, fc.state());
        }
        if (req.url === "/api/fedex/check") {
          const out = await fc.read();
          return json(out.status, out);
        }
      }
      json(404, { error: "Unavailable" });
    } catch {
      json(503, { error: "Connector unavailable" });
    }
  });
  app.listen(Number(process.env.DDOPS_PORT || 4319), "127.0.0.1", () => {
    host = "127.0.0.1:" + app.address().port;
    console.log("DDopS local monitor http://" + host);
  });
  for (const s of ["SIGINT", "SIGTERM"])
    process.once(s, async () => {
      fc.toggle(false);
      app.close();
      await client.close();
      process.exit(0);
    });
}
main().catch((e) => {
  console.error("Cannot connect to local MCP server:", e.message);
  process.exitCode = 1;
});
