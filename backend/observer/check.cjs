"use strict";
// Local requests only. Use a temporary copy so test activity never enters the site's database.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StdioClientTransport,
} = require("@modelcontextprotocol/sdk/client/stdio.js");
const { createFedEx } = require("./fedex.cjs");
const dir = fs.mkdtempSync(path.join(__dirname, ".verify-"));
for (const file of fs
  .readdirSync(__dirname)
  .filter((f) => f.endsWith(".cjs") || f === "index.html"))
  fs.copyFileSync(path.join(__dirname, file), path.join(dir, file));
async function main() {
  const gate = createFedEx({});
  assert.equal(gate.state().enabled, false);
  assert.equal(gate.toggle(true), false);
  assert.equal((await gate.read()).status, 409);
  const c = new Client({ name: "local-check", version: "1.0.0" });
  const child = spawn(
    process.execPath,
    ["--require", "./instrument.cjs", "website.cjs"],
    {
      cwd: dir,
      env: {
        ...process.env,
        FEDEX_ENABLED: "false",
        DDOPS_PORT: "0",
        DDOPS_SERVICE: "test-local",
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  const timeout = setTimeout(() => child.kill(), 30000);
  try {
    const [data] = await once(child.stdout, "data");
    const origin = data.toString().trim().split(" ").pop();
    const html = await (await fetch(origin)).text();
    const nonce = html.match(/nonce="([0-9a-f]+)"/)[1];
    const api = async () => (await fetch(origin + "/__ddops/overview")).json();
    assert.equal((await api()).fedex.enabled, false);
    assert.equal(
      (
        await fetch(origin + "/api/fedex/on", {
          method: "POST",
          headers: { origin, "x-ddops-local": nonce },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await fetch(origin + "/api/health", {
          headers: { origin: "https://example.org" },
        })
      ).status,
      403,
    );
    const observed = await fetch(origin + "/api/health", {
      headers: { Authorization: "Bearer private_marker", "X-Trace-ID": "untrusted" },
    });
    assert.equal(observed.status, 200);
    const traceId = observed.headers.get("x-trace-id");
    assert.match(traceId, /^[0-9a-f]{32}$/);
    assert.equal(
      (await fetch(origin + "/private_marker?email=private_marker")).status,
      404,
    );
    let out = await api();
    for (let i = 0; i < 16 && !out.metrics.length; i++) {
      await new Promise((r) => setTimeout(r, 500));
      out = await api();
    }
    const span = out.traces.find((t) => t.status === 200 && t.group === "api");
    assert.equal(span?.trace_id, traceId);
    assert(span && out.logs.some((l) => l.trace_id === span.trace_id));
    assert(out.metrics.some((m) => m.result === "2xx" && m.total >= 2));
    assert(!JSON.stringify(out).includes("private_marker"));
    await c.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [path.join(dir, "mcp.cjs")],
      }),
    );
    const tools = (await c.listTools()).tools;
    assert.equal(tools.length, 4);
    assert(tools.every((t) => t.annotations.readOnlyHint));
    const evidence = await c.callTool({
      name: "trace_evidence",
      arguments: { trace_id: span.trace_id },
    });
    const rows = JSON.parse(evidence.content[0].text).rows;
    assert.equal(rows.length, 2);
    for (const [name, args] of [
      ["delete_logs", {}],
      ["recent_logs", { limit: 500 }],
      ["trace_evidence", { trace_id: "bad" }],
    ]) {
      let denied = false;
      try {
        denied = Boolean((await c.callTool({ name, arguments: args })).isError);
      } catch {
        denied = true;
      }
      assert(denied);
    }
    assert.equal((await api()).traces.length, out.traces.length);
    console.log(
      "PASS. HTTP -> OpenTelemetry -> SQLite -> MCP -> website. Trace " +
        span.trace_id,
    );
    console.log(
      "PASS. Redaction, origin check, disabled FedEx, bounded reads, write denial and no refresh loop.",
    );
  } finally {
    clearTimeout(timeout);
    await c.close();
    if (child.exitCode === null && child.signalCode === null) {
      const ended = once(child, "exit");
      child.kill();
      await ended;
    }
    fs.rmSync(dir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 250,
    });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
