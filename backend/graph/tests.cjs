const test = require("node:test"),
  a = require("node:assert/strict");
const { clean, project } = require("./model.cjs");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const event = (signal, id, values = {}) =>
  clean({
    service: "test",
    signal,
    id,
    observed_at: new Date(Date.now() - 500).toISOString(),
    ...values,
  });
const id = "acf07aa1fcbb4e379ca1dcf03bb11482",
  s = "abcdefab12345678";
const request = () =>
  event("trace", "http", {
    trace_id: id,
    span_id: s,
    status: 503,
    group: "api.check",
  });
test("Empty inputs stay empty", () =>
  a.deepEqual(project([]), { nodes: [], edges: [] }));
test("Unapproved fields and missing trace references are refused", () => {
  a.throws(() =>
    event("log", "x", { level: "ERROR", event: "bad", message: "forbidden" }),
  );
  a.throws(() => event("trace", "x", { span_id: s, status: 500 }));
  a.throws(() =>
    event("code", "x", { revision: "bad", symbol: "unapproved/expression" }),
  );
});
test("A 503 and a cited agent statement remain distinct", () => {
  const e = request(),
    f = event("agent", "review", {
      run: "review",
      role: "Judge",
      verdict: "insufficient",
      refs: [e.ref],
    });
  const g = project([f, e]);
  a.equal(g.nodes.filter((n) => n.kind === "Finding").length, 1);
  a.equal(g.edges.find((x) => x.rel === "CITES").mode, "derived");
  a.equal(g.edges.find((x) => x.rel === "RETURNED").mode, "observed");
  a.equal(project([f]).nodes.length, 0);
});
test("No SQL or code issue is inferred from a trace without evidence", () => {
  const g = project([request()]);
  a.ok(!g.nodes.some((n) => n.kind === "Code" || n.kind === "Database"));
});
test("Code exception, SQL error and host link require supplied fields", () => {
  const rows = [
    event("sql", "q", {
      trace_id: id,
      sql_code: "SQLITE_BUSY",
      fingerprint: "stmtA",
      db: "orders",
    }),
    event("code", "c", {
      trace_id: id,
      symbol: "reader",
      revision: "abc",
      line: 50,
      code: "ReadError",
    }),
    event("server", "h", { server: "db-host", code: "StorageUnavailable" }),
  ];
  const g = project(rows);
  a.equal(g.nodes.filter((n) => n.kind === "Error").length, 3);
  a.equal(g.nodes.find((n) => n.kind === "Code").label, "reader:50");
  a.ok(g.edges.some((l) => l.rel === "QUERIED"));
});
test("Explicit parent IDs are trace scoped", () => {
  let parent = request();
  let child = event("trace", "c", {
    span_id: "0123456789abcdef",
    parent: s,
    trace_id: id,
  });
  a.equal(
    project([child, parent]).edges.filter((l) => l.rel === "PARENT_OF").length,
    1,
  );
  a.equal(
    project([{ ...child, trace_id: "f".repeat(32) }, parent]).edges.filter(
      (l) => l.rel === "PARENT_OF",
    ).length,
    0,
  );
});
test("Counter snapshots never inflate totals", () => {
  let observed = event("metric", "t", { metric: "calls", total: 4, run: "x" });
  let next = event("metric", "t2", { metric: "calls", total: 5, run: "x" });
  next.observed_at = new Date().toISOString();
  let g = project([next, observed]);
  a.equal(JSON.parse(g.nodes.find((n) => n.kind === "Metric").fields).total, 5);
});
test("Only explicitly overdue heartbeats flag silence", () => {
  const late = clean({
    id: "a",
    service: "queue",
    signal: "heartbeat",
    observed_at: new Date(Date.now() - 5000).toISOString(),
    due: new Date(Date.now() - 1000).toISOString(),
  });
  const later = event("heartbeat", "b", {
    service: "queue",
    due: new Date(Date.now() + 10000).toISOString(),
  });
  a.ok(project([late]).nodes.some((n) => n.kind === "Issue"));
  a.ok(!project([later, late]).nodes.some((n) => n.kind === "Issue"));
});
test("Idempotency, conflict and atomic rollback in private store", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "graph-test-"));
  const db = require("./inputs.cjs").source(dir);
  const e = request();
  a.deepEqual(db.add([e]), db.add([e]));
  a.throws(
    () =>
      db.add([
        { ...e, id: "new" },
        { ...e, status: 200 },
      ]),
    /conflict/,
  );
  const rows = db.read().rows.filter((x) => x.service === "test");
  a.equal(rows.length, 1);
  db.close();
  fs.rmSync(dir, { recursive: true });
});

test("Hosted graph links the agent only to records cited by its report", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ddops-report-"));
  const db = require("./inputs.cjs").source(dir);
  try {
    const row = request();
    const output = {evidence:[row], findings:[{kind:"http_error",ref:row.ref}]};
    const report = {created:row.observed_at,id,output:JSON.stringify(output)};
    const result = db.read([report]);
    const agent = result.rows.find(x=>x.signal==="agent");
    a.deepEqual(agent.refs,[row.ref]);
    a.ok(project(result.rows).edges.some(e=>e.rel==="CITES"));
    output.findings[0].ref="missing";
    const next=db.read([{...report,output:JSON.stringify(output)}]);
    a.ok(!next.rows.some(x=>x.signal==="agent"));
  } finally {
    db.close();
    fs.rmSync(dir,{recursive:true});
  }
});
