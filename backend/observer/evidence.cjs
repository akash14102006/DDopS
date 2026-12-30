"use strict";
// Local storage is untrusted input. Reject unknown fields and arbitrary strings before MCP serialization.
const { z } = require("zod");
const hex = n => z.string().regex(new RegExp("^[0-9a-f]{"+n+"}$"));
const run = hex(8);
const result = z.enum(["1xx","2xx","3xx","4xx","5xx","aborted","ok","error"]);
const fields = {
  run, sql_code:z.number().int().min(0).max(65535).optional(), span_id:hex(16), kind:z.enum(["http","worker","database","external"]),
  operation:z.enum(["home","api","other","healthz","readyz","api.me","api.ops.overview","api.ops.settings",
    "api.ops.sync","api.ops.fedex","api.session","postgres.statement","sqlite.read","sqlite.write","sqlite.batch","fedex.poll",
    "fedex.verify","fedex.oauth","fedex.track","agent.run","model.request","connector.request","otlp.export"]),
  category:z.enum(["none","server","request","access","rate_limit","database","operation","upstream_http","timeout","network","cancelled"]),
  status:z.number().int().min(0).max(599).optional(),result,
  method:z.enum(["GET","HEAD","POST","PUT","PATCH","OPTIONS","DELETE","OTHER"]).optional(),
  group:z.enum(["home","api","other"]).optional()
};
const schemas = {
  metric:z.strictObject({run,metric:z.enum(["website.requests","website.volume","website.errors"]),result:result.optional(),total:z.number().int().nonnegative()}),
  trace:z.strictObject({...fields,parent_id:hex(16).nullable(),ms:z.number().nonnegative()}),
  log:z.strictObject({...fields,level:z.enum(["INFO","WARN","ERROR"]),event:z.enum(["request.aborted","request.finished","operation.finished"])})
};
const serviceName=z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.-]{0,47}$/);
function decode({payload,ts,signal,id,service,trace_id}){
  if(!Object.hasOwn(schemas,signal)||!Number.isSafeInteger(id)||payload.length>2000)throw Error();
  serviceName.parse(service);
  if(signal==="metric")z.null().parse(trace_id);
  else hex(32).parse(trace_id);
  return {signal,id,service,trace_id,observed_at:new Date(ts).toISOString(),...schemas[signal].parse(JSON.parse(payload))};
}
module.exports = {decode};
