"use strict";
const { AsyncLocalStorage } = require("node:async_hooks");
const { trace, ROOT_CONTEXT, SpanKind, SpanStatusCode, SeverityNumber } = require("@opentelemetry/api");
const contexts = new AsyncLocalStorage();
const requests = new WeakMap();
const operations = new Set(["postgres.statement", "sqlite.read", "sqlite.write", "sqlite.batch", "fedex.poll", "fedex.verify",
  "fedex.oauth", "fedex.track", "model.request", "connector.request", "otlp.export", "agent.run"]);
module.exports = (tracer, logger) => {
  function child(operation, kind) {
    const parent = contexts.getStore();
    if (!operations.has(operation) || (!parent && kind !== "worker")) return;
    const span = tracer.startSpan(operation, {kind: kind === "worker" ? SpanKind.INTERNAL : SpanKind.CLIENT}, parent || ROOT_CONTEXT);
    const ctx = trace.setSpan(parent || ROOT_CONTEXT, span);
    function end(category = "none", status, sqlCode) {
      const fields = { kind, operation, category, result: category === "none" ? "ok" : "error" };
      if (Number.isInteger(status)) fields.status = status;
      if (kind === "database" && Number.isInteger(sqlCode) && sqlCode>=0 && sqlCode<=65535) fields.sql_code=sqlCode;
      span.setAttributes(fields);
      if (category !== "none") span.setStatus({code:SpanStatusCode.ERROR});
      if (category !== "none" || kind !== "database") {
        const level = category === "none" ? "INFO" : "ERROR";
        logger.emit({context:ctx,body:"operation.finished",attributes:fields,
          severityNumber:SeverityNumber[level],severityText:level});
      }
      span.end();
    }
    return {ctx, end, span};
  }
  return {
    attach(req, ctx) { requests.set(req, ctx); },
    handle(req, fn) { return contexts.run(requests.get(req), fn); },
    traceId() { return trace.getSpan(contexts.getStore() || ROOT_CONTEXT)?.spanContext().traceId; },
    database(operation, fn) {
      const s = child(operation, "database");
      if (!s) return fn();
      try {
        const result = contexts.run(s.ctx, fn);
        s.end();
        return result;
      } catch(e) { s.end("database",undefined,e.errcode); throw e; }
    },
    async worker(operation, fn) {
      const s = child(operation, "worker");
      if (!s) return fn();
      try {
        const result = await contexts.run(s.ctx, fn);
        s.end(result?.ok === false ? "request" : "none", result?.status);
        return result;
      } catch(e) { s.end("operation"); throw e; }
    },
    async fetch(operation, url, init) {
      const s = child(operation, "external");
      if (!s) return fetch(url, init);
      const {traceId,spanId} = s.span.spanContext();
      const headers = new Headers(init.headers);
      headers.set("traceparent", "00-"+traceId+"-"+spanId+"-01");
      try {
        const res = await contexts.run(s.ctx, () => fetch(url,{...init,headers}));
        s.end(res.ok ? "none" : "upstream_http", res.status);
        return res;
      } catch(e) {
        s.end(e.name === "TimeoutError" ? "timeout" : e.name === "AbortError" ? "cancelled" : "network");
        throw e;
      }
    }
  };
};
