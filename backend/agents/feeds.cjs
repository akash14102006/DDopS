"use strict";
// Server-only adapters. Call only with trusted, scoped records from the host.
// Resubmit an event with the same ID and original time on retry.
const { createHmac } = require("node:crypto");
const { ingest } = require("./client.cjs");
function pseudonym(key, kind, value) {
  if (!Buffer.isBuffer(key) || key.length < 32 || typeof value !== "string" || !value.trim()) {
    throw Error("A workspace secret and nonempty source identity are required");
  }
  return createHmac("sha256", key).update(kind + "\0" + value).digest("hex");
}
function parcelKey(key, source, reference) {
  return pseudonym(key, "parcel." + source, reference);
}
function delivery(key, { source, eventId, reference, occurredAt, stage, customerStage, nextUpdateDue, traceId,lat,lon }) {
  // source must be an allowlisted first-party source alias. No provider credentials here.
  if (!source || /fedex/i.test(source) || source!==process.env.DDOPS_DISPATCH_SOURCE) throw Error("FedEx is disabled in this adapter");
  return ingest([{
    id: pseudonym(key, "event." + source, eventId),
    service: source, signal: "delivery", observed_at: occurredAt,
    parcel_hash: parcelKey(key, source, reference), stage, customer_stage:customerStage, due: nextUpdateDue, trace_id: traceId,lat,lon
  }]);
}
function dbError({ id, service, occurredAt, traceId, spanId, code, statementFingerprint }) {
  // Supply a precomputed label from the DB instrumentation, never the query or message.
  if (!/^[A-Z0-9_]{3,60}$/.test(code) || !/^[a-f0-9]{16,64}$/.test(statementFingerprint)) {
    throw Error("Only a database code and a redacted fingerprint are accepted");
  }
  return ingest([{id, service, observed_at: occurredAt, signal: "sql", trace_id: traceId,
    span_id: spanId, sql_code: code, fingerprint: statementFingerprint}]);
}
function heartbeat({id, service, occurredAt, due}) {
  return ingest([{id, service, observed_at: occurredAt, signal:"heartbeat", due}]);
}
module.exports = Object.freeze({ parcelKey, delivery, dbError, heartbeat });
