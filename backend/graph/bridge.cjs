// Import only in a trusted server process. Never ship the ingestion key in frontend bundles.
const { readFileSync } = require("node:fs"),
  { join } = require("node:path");
async function request(endpoint, body) {
  const token = readFileSync(
    join(process.env.GRAPH_HOME || join(__dirname, ".runtime"), "ingest.key"),
    "utf8",
  ).trim();
  const port = Number(process.env.GRAPH_PORT || 8796);
  const r = await fetch("http://127.0.0.1:" + port + "/api/" + endpoint, {
    method: body ? "POST" : "GET",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: "Bearer " + token,
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw Error("Graph request failed " + r.status);
  return r.json();
}
module.exports = {
  ingest: (events) => request("events", events),
  readContext: (id) => request("context?id=" + encodeURIComponent(id)),
  snapshot: () => request("graph"),
  cite: ({ id, service, run, role, verdict, refs, observed_at }) =>
    request("events", [
      {
        id,
        service,
        signal: "agent",
        run,
        role,
        verdict,
        refs,
        observed_at,
        field: "external",
      },
    ]),
};
