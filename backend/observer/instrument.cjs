"use strict";
// Preload into a Node HTTP server. No external network exporter and no capture of request content.
const dc = require("node:diagnostics_channel");
const {
  trace,
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  SeverityNumber,
} = require("@opentelemetry/api");
const {
  TracerProvider,
  SimpleSpanProcessor,
} = require("@opentelemetry/sdk-trace");
const {
  MeterProvider,
  PeriodicExportingMetricReader,
} = require("@opentelemetry/sdk-metrics");
const {
  LoggerProvider,
  SimpleLogRecordProcessor,
} = require("@opentelemetry/sdk-logs");
const name =
  process.env.DDOPS_SERVICE ||
  (process.argv[1] === require.resolve("./website.cjs")
    ? "local-monitor"
    : "website");
if (!/^[a-zA-Z][a-zA-Z0-9_.-]{0,47}$/.test(name))
  throw Error("Invalid DDOPS_SERVICE");
if (process.argv[1] === require.resolve("./website.cjs") && name !== "test-local")
  process.env.DDOPS_STORE = ".starter";
const write = require("./store.cjs").writer();
let signalFailure
const run = require("node:crypto").randomUUID().slice(0, 8);
function exporter(fn) {
  return {
    export(batch, done) {
      try {
        fn(batch);
        done({ code: 0 });
      } catch {
        console.error("DDopS local export failed");
        done({ code: 1 });
      }
    },
    async shutdown() {},
    async forceFlush() {},
  };
}
const spanExport = exporter((batch) => {
  for (const s of batch)
    write(name, "trace", s.spanContext().traceId, {
      span_id: s.spanContext().spanId,
      parent_id: s.parentSpanContext?.spanId || null, run,
      ...s.attributes,
      ms: Math.round((s.duration[0] * 1000 + s.duration[1] / 1e6) * 100) / 100,
    });
});
const logExport = exporter((batch) => {
  for (const l of batch)
    write(name, "log", l.spanContext.traceId, {
      span_id: l.spanContext.spanId, run, level: l.severityText,
      event: l.body,
      ...l.attributes,
    });
});
const metricExport = exporter((batch) => {
  for (const scope of batch.scopeMetrics)
    for (const m of scope.metrics) {
      for (const pt of m.dataPoints)
        write(name, "metric", null, {
          run,
          metric: m.descriptor.name,
          ...pt.attributes,
          total: pt.value,
        });
    }
});
const tp = new TracerProvider({
  spanProcessors: [new SimpleSpanProcessor({ exporter: spanExport })],
});
const lp = new LoggerProvider({
  processors: [new SimpleLogRecordProcessor({ exporter: logExport })],
});
const mp = new MeterProvider({
  readers: [
    new PeriodicExportingMetricReader({
      exporter: metricExport,
      exportIntervalMillis: 5000,
      exportTimeoutMillis: 3000,
    }),
  ],
});
const tracer = tp.getTracer("ddops.http");
const logger = lp.getLogger("ddops.http");
const ops = require("./operations.cjs")(tracer, logger);
const volume = mp.getMeter("ddops.http").createCounter("website.volume");
const errors = mp.getMeter("ddops.http").createCounter("website.errors");
const requests = mp.getMeter("ddops.http").createCounter("website.requests");
const methods = new Set([
  "GET",
  "POST",
  "PUT",
  "DELETE",
  "PATCH",
  "HEAD",
  "OPTIONS",
]);
dc.subscribe("http.server.request.start", ({ request: req, response: res }) => {
  try {
    const path = (req.url || "").split("?")[0];
    if (path==="/ops/graph" || path.startsWith("/ops/graph/") || ["/__ddops/overview","/favicon.ico","/api/ops/metrics","/api/ops/events","/api/events"].includes(path)
        || /^\/api\/ops\/(investigations|incidents|sources|journeys|usage|llm)(\/|$)/.test(path) || path.startsWith("/api/observer/")) return;
    const method = methods.has(req.method) ? req.method : "OTHER";
    // Never store full URLs, headers, body, customer IDs, SQL or raw exceptions.
    const group =
      path === "/" ? "home" : path.startsWith("/api/") ? "api" : "other";
    const span = tracer.startSpan(
      "HTTP " + method,
      { kind: SpanKind.SERVER },
      ROOT_CONTEXT,
    );
    const ctx = trace.setSpan(ROOT_CONTEXT, span);
    ops.attach(req,ctx);
    // Account handlers use X-Request-ID for their own support UUID.
    res.setHeader("X-Trace-ID", span.spanContext().traceId);
    const operation = ["/healthz","/readyz","/api/me","/api/ops/overview","/api/ops/settings","/api/ops/sync","/api/ops/fedex","/api/session"].includes(path)
      ? path.slice(1).replaceAll("/",".") : group;
    let ended = false;
    function end(aborted) {
      if (ended) return;
      ended = true;
      try {
        const status = aborted ? 0 : res.statusCode;
        const result = aborted ? "aborted" : Math.floor(status / 100) + "xx";
        const category = aborted ? "cancelled" : status >= 500 ? "server" :
          [401,403].includes(status) ? "access" : status === 429 ? "rate_limit" : status >= 400 ? "request" : "none";
        const fields = { kind:"http", operation, method, group, status, result, category };
        span.setAttributes(fields);
        if (aborted || status >= 500)
          span.setStatus({ code: SpanStatusCode.ERROR });
        const level =
          aborted || status >= 500 ? "ERROR" : status >= 400 ? "WARN" : "INFO";
        logger.emit({
          context: ctx,
          body: aborted ? "request.aborted" : "request.finished",
          attributes: fields,
          severityNumber: SeverityNumber[level],
          severityText: level,
        });
        requests.add(1, { result });
        volume.add(1);
        errors.add(Number(aborted || status >= 400));
        if(aborted || status >= 400)signalFailure?.()
      } catch {
        console.error("DDopS request observation failed");
      } finally {
        span.end();
      }
    }
    res.once("finish", () => end(false));
    res.once("close", () => end(!res.writableFinished));
  } catch {
    console.error("DDopS unable to start observation");
  }
});
module.exports = {
  ...ops, run,
  onFailure: fn=>{signalFailure=fn},
  shutdown: () => Promise.all([mp.shutdown(),lp.shutdown(),tp.shutdown()]),
  flush: async () =>
    Promise.all([tp.forceFlush(), lp.forceFlush(), mp.forceFlush()]),
};
