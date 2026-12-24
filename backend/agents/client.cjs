"use strict";
// Server-only client. Apply DDopS role, case ownership and CSRF checks before each call.
// Never send a browser-provided reviewer identity or return the backend key.
const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const hosted = process.env.DDOPS_CATALYST === "1" && process.env.X_ZOHO_CATALYST_LISTEN_PORT;
const home = hosted ? join(__dirname, ".runtime") : process.env.DDOPS_HOME || join(__dirname, ".runtime");
const origin = hosted ? "https://ddopsagent-50049432039.development.catalystappsail.in" :
  "http://127.0.0.1:" + Number(process.env.DDOPS_AGENT_PORT || 8791);
function pathFor(id) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw Error("Invalid run");
  return "/runs/" + id;
}
async function call(path, body, stream = false, signal) {
  const secret = (await readFile(join(home, "backend.key"), "utf8")).trim();
  const gateway = hosted ? await readFile(join(home,"gateway.key"),"utf8").catch(e=>{
    if(e.code!=="ENOENT")throw e;
  }) : null;
  const response = await fetch(origin + path, {
    method: body ? "POST" : "GET",
    headers: { ...(gateway ? {"X-DDops-Gateway":gateway.trim()} : {}), Authorization: "Bearer " + secret, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: signal || AbortSignal.timeout(stream ? 165000 : 25000),
  });
  if (!response.ok) {
    const err = new Error("Investigation backend returned " + response.status);
    err.status = response.status;
    throw err;
  }
  return stream ? response.body : response.json();
}
module.exports = Object.freeze({
  llm: filters=>call('/llm',filters),
  host: payload=>call('/host',payload),
  journeys: ()=>call('/journeys'),
  history:id=>call(pathFor(id)+'/history'),
  cancel:id=>call(pathFor(id)+'/cancel',{}),
  health: () => call("/health"),
  ingest: events => call("/events", events),
  ask: ({question, trace_id, parcel_hash}) => call("/runs", {question, trace_id, parcel_hash}),
  recent: () => call("/runs"),
  detail: id => call(pathFor(id)),
  stream: (id, after = 0, signal) => {
    if (!Number.isSafeInteger(after) || after < 0) throw Error("Invalid cursor");
    return call(pathFor(id) + "/stream?after=" + after, undefined, true, signal);
  },
  review: (id, principal, choice, reason) => call(pathFor(id) + "/review",
    {reviewer: principal.id, choice, reason}),
});
