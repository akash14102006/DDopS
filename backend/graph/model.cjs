"use strict";
const { createHash } = require("node:crypto");
const hash = (...fields) =>
  createHash("sha256")
    .update(JSON.stringify(fields))
    .digest("hex")
    .slice(0, 24);
const kinds = new Set([
  "trace",
  "log",
  "metric",
  "sql",
  "db",
  "code",
  "server",
  "issue",
  "agent",
  "heartbeat",
]);
const allowed = new Set(
  "id ref trace_id span_id parent method group event level metric result run sql_code fingerprint revision symbol server db code role verdict field".split(
    " ",
  ),
);
const names = new Set([
  "service",
  "observed_at",
  "signal",
  "refs",
  "ms",
  "status",
  "total",
  "due",
  "line",
  "value",
  "unit",
  ...allowed,
]);
function clean(o) {
  if (
    !o ||
    !kinds.has(o.signal) ||
    !o.service ||
    !o.id ||
    !o.observed_at ||
    Object.keys(o).some((k) => !names.has(k))
  )
    throw Error("fields");
  const t = Date.parse(o.observed_at);
  if (
    !Number.isFinite(t) ||
    t > Date.now() + 30000 ||
    !/(Z|[+-]\d\d:\d\d)$/.test(o.observed_at)
  )
    throw Error("time");
  const x = {};
  for (const [k, v] of Object.entries(o)) {
    if (v == null) continue;
    if (["total", "ms", "status", "line", "value"].includes(k)) {
      if (
        !Number.isFinite(v) ||
        (k === "status" && (!Number.isInteger(v) || v < 0 || v > 599))
      )
        throw Error("number");
    } else if (k === "refs") {
      if (
        !Array.isArray(v) ||
        v.length > 12 ||
        !v.every((id) => typeof id === "string" && /^[a-f0-9]{24}$/.test(id))
      )
        throw Error("refs");
    } else if (k === "due" || k === "observed_at") {
      if (!Number.isFinite(Date.parse(v))) throw Error("date");
    } else if (typeof v !== "string" || !/^[\w.:%-]{1,96}$/.test(v))
      throw Error("tag");
    x[k] = v;
  }
  if (x.trace_id && !/^[a-f0-9]{32}$/.test(x.trace_id)) throw Error("trace");
  for (const k of ["span_id", "parent"])
    if (x[k] && !/^[a-f0-9]{16}$/.test(x[k])) throw Error("span");
  if (x.signal === "heartbeat" && Date.parse(x.due) <= t)
    throw Error("Invalid schedule");
  const req = {
    trace: ["trace_id", "span_id"],
    log: ["event", "level"],
    sql: ["sql_code", "fingerprint"],
    metric: ["metric"],
    code: ["symbol", "revision"],
    db: ["db"],
    server: ["server"],
    issue: ["code"],
    agent: ["role", "run", "refs"],
    heartbeat: ["due"],
  };
  if (
    req[x.signal].some((k) => x[k] == null) ||
    (x.signal === "metric" && x.value == null && x.total == null)
  )
    throw Error("missing");
  x.observed_at = new Date(t).toISOString();
  x.ref = hash(x.service, x.signal, x.id, x.observed_at);
  return x;
}
function project(rows) {
  const nodes = new Map(),
    links = new Map(),
    sources = new Map(),
    spans = new Map(),
    deferred = [];
  const sorted = [...rows].sort(
    (a, b) => Date.parse(a.observed_at) - Date.parse(b.observed_at),
  );
  for (const e of sorted) {
    const t = Date.parse(e.observed_at),
      r = e.ref;
    function node(kind, key, label, fields = {}, state = "observed") {
      const id = hash(kind, key),
        old = nodes.get(id);
      nodes.set(id, {
        id,
        kind,
        label,
        state,
        at: t,
        first: old?.first ?? t,
        source: e.service,
        ref: r,
        count: (old?.count || 0) + 1,
        fields: JSON.stringify(fields),
      });
      return id;
    }
    function edge(a, b, rel, why, mode = "observed", citation) {
      if (!a || !b || a === b) return;
      const id = hash(a, b, rel);
      links.set(id, { id, a, b, rel, why, mode, at: t, ref: r, ...(citation?{citation}:{}) });
    }
    if (e.signal === "agent") {
      deferred.push({ e, node, edge });
      continue;
    }
    const svc = node("Service", e.service, e.service, { service: e.service });
    const tr =
      e.trace_id &&
      node("Trace", e.trace_id, "Trace · " + e.trace_id.slice(0, 7), {
        trace_id: e.trace_id,
      });
    const host =
      e.server && node("Server", e.server, e.server, { server: e.server });
    if (host)
      edge(svc, host, "RUNS_ON", "The event carries this server identity.");
    let anchor = tr || svc,
      signal;
    const traceFields = e.trace_id ? { trace_id: e.trace_id } : {};
    switch (e.signal) {
      case "trace": {
        const api =
          !e.db && e.group &&
          node(
            "API",
            [e.service, e.method, e.group],
            [e.method, e.group].filter(Boolean).join(" "),
            { group: e.group, method: e.method },
          );
        if (api)
          edge(svc, api, "EXPOSES", "Recorded request group on this service.");
        edge(
          api || svc,
          tr,
          "HANDLED",
          "Request and trace ID recorded together.",
        );
        signal = node(
          "Span",
          [e.trace_id, e.span_id],
          (e.db ? e.db : e.status === 0
            ? "Aborted"
            : e.status
              ? "HTTP " + e.status
              : "Span") + (e.ms != null ? " · " + e.ms + " ms" : ""),
          {
            ...traceFields,
            span_id: e.span_id,
            parent: e.parent, db:e.db,
            status: e.status,
            ms: e.ms,
          },
          e.status === 0 || e.status >= 400 ? "failed" : "observed",
        );
        spans.set(e.trace_id + e.span_id, signal);
        edge(tr, signal, "CONTAINS", "The span belongs to this trace.");
        if(e.db){
          const db=node("Database",[e.service,e.db],e.db,{db:e.db})
          edge(signal,db,"QUERIED","Database operation recorded on this span.")
        }
        if (e.parent) deferred.push({ e, edge, signal });
        if (e.status === 0 || e.status >= 400) {
          const code = e.status === 0 ? "Request aborted" : "HTTP " + e.status;
          const error = node(
            "Error",
            [signal, code],
            code,
            {
              ...traceFields,
              status: e.status,
              category:
                e.status >= 500
                  ? "Server response"
                  : e.status >= 400
                    ? "Client response"
                    : "Aborted request",
            },
            "failed",
          );
          edge(
            signal,
            error,
            "RETURNED",
            "Observed HTTP outcome. It does not establish the root cause.",
          );
        }
        break;
      }
      case "log":
        signal = node(
          "Log",
          r,
          e.event,
          {
            ...traceFields,
            level: e.level,
            status: e.status,
            span_id: e.span_id,
          },
          ["FATAL", "ERROR"].includes(e.level) ? "failed" : "observed",
        );
        edge(
          anchor,
          signal,
          "LOGGED",
          tr ? "Exact trace ID in the log." : "Log attributed to this service.",
        );
        break;
      case "metric":
        signal = node(
          "Metric",
          [e.service, e.metric, e.result, e.run, e.server, e.trace_id],
          e.metric + (e.result ? " · " + e.result : ""),
          {
            ...traceFields,
            total: e.total,
            value: e.value,
            unit: e.unit,
            process: e.run,
            result: e.result,
          },
        );
        edge(
          anchor,
          signal,
          "MEASURED",
          tr
            ? "Explicit trace exemplar."
            : "Service measurement. No per-request attribution.",
        );
        break;
      case "sql":
      case "db": {
        const db = node(
          "Database",
          [e.service, e.db || e.fingerprint],
          e.db || "SQL · " + e.fingerprint.slice(0, 7),
          { db: e.db, fingerprint: e.fingerprint, ms: e.ms },
        );
        edge(
          anchor,
          db,
          "QUERIED",
          tr
            ? "Database event recorded in this trace."
            : "Database event from the same service.",
        );
        signal = db;
        if (e.sql_code || e.code) {
          signal = node(
            "Error",
            r,
            e.sql_code || e.code,
            {
              ...traceFields,
              code: e.sql_code || e.code,
              fingerprint: e.fingerprint,
            },
            "failed",
          );
          edge(
            db,
            signal,
            "REPORTED",
            "Driver or database error code on the same observation.",
          );
        }
        break;
      }
      case "code":
        signal = node(
          "Code",
          [e.service, e.revision, e.symbol, e.line],
          e.symbol + (e.line ? ":" + e.line : ""),
          { revision: e.revision, symbol: e.symbol, line: e.line },
        );
        edge(
          anchor,
          signal,
          "REFERENCES",
          "A source symbol was observed. A code reference alone is not a defect.",
        );
        if (e.code)
          edge(
            signal,
            node(
              "Error",
              r,
              e.code,
              { ...traceFields, code: e.code, line:e.line },
              "failed",
            ),
            "RAISED",
            "Exception recorded at this source frame.",
          );
        break;
      case "server":
        signal = host;
        if (e.code)
          edge(
            host,
            node("Error", r, e.code, { code: e.code }, "failed"),
            "REPORTED",
            "Explicit error from this server.",
          );
        break;
      case "heartbeat":
        signal = node("Heartbeat", [e.service, e.server], "Heartbeat", {
          due: e.due,
        });
        edge(
          host || svc,
          signal,
          "EMITTED",
          "Last scheduled heartbeat in the displayed window.",
        );
        break;
      case "issue":
        signal = node(
          "Issue",
          r,
          e.code,
          { ...traceFields, code: e.code, line:e.line },
          "flagged",
        );
        edge(
          anchor,
          signal,
          "FLAGGED",
          "An upstream detector flagged this observation.",
          "derived",
        );
        break;
    }
    if (signal) sources.set(r, signal);
  }
  for (const { e, node, edge, signal } of deferred) {
    if (e.parent && signal) {
      edge(
        spans.get(e.trace_id + e.parent),
        signal,
        "PARENT_OF",
        "Parent span and child share the same trace ID.",
      );
      continue;
    }
    const refs = e.refs?.filter((x) => sources.has(x));
    if (!refs?.length) continue;
    const agent = node(
      "Agent",
      [e.run, e.role],
      e.role,
      { run_id: e.run, role: e.role, mode: e.field || "external" },
      "observed",
    );
    const finding = node(
      "Finding",
      e.ref,
      e.verdict || "Review needed",
      {
        run_id: e.run,
        verdict: e.verdict,
        linked: refs.length,
        missing: e.refs.length - refs.length,
      },
      "candidate",
    );
    edge(
      agent,
      finding,
      "FLAGGED",
      "Recorded agent output. Requires review.",
      "derived",
    );
    for (const ref of refs)
      edge(
        finding,
        sources.get(ref),
        "CITES",
        "The agent cited this specific record. Causality is unverified.",
        "derived", ref,
      );
  }
  for (const n of [...nodes.values()])
    if (
      n.kind === "Heartbeat" &&
      Date.parse(JSON.parse(n.fields).due) < Date.now()
    ) {
      const id = hash("Overdue", n.id, n.ref),
        link = hash(n.id, id, "OVERDUE");
      nodes.set(id, {
        ...n,
        id,
        kind: "Issue",
        label: "Heartbeat overdue",
        state: "flagged",
        at: Date.parse(JSON.parse(n.fields).due),
      });
      links.set(link, {
        id: link,
        a: n.id,
        b: id,
        rel: "FLAGGED",
        why: "An explicit heartbeat deadline passed without a newer observation.",
        mode: "derived",
        at: n.at,
        ref: n.ref,
      });
    }
  const arr = [...nodes.values()].sort((a, b) => b.at - a.at);
  const ids = new Set(arr.map((x) => x.id));
  return {
    nodes: arr,
    edges: [...links.values()].filter((e) => ids.has(e.a) && ids.has(e.b)),
  };
}
module.exports = { hash, clean, project };
