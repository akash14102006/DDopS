"use strict";
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StdioClientTransport,
} = require("@modelcontextprotocol/sdk/client/stdio.js");
const tools = [
  "recent_traces",
  "recent_logs",
  "recent_metrics",
  "trace_evidence",
];
async function connect() {
  const client = new Client({ name: "ddops-site", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [require.resolve("./mcp.cjs")],
    stderr: "ignore",
    env: { DDOPS_STORE: process.env.DDOPS_STORE || ".local" },
    maxBufferSize: 65536,
  });
  try {
    await client.connect(transport, { timeout: 6000 });
    const list = await client.listTools({}, { timeout: 4000 });
    if (
      list.nextCursor || new Set(list.tools.map(t=>t.name)).size !== tools.length || list.tools.length !== tools.length ||
      !list.tools.every(
        (t) => tools.includes(t.name) && t.annotations?.readOnlyHint === true,
      )
    )
      throw Error("Unexpected MCP capabilities");
    async function read(name, args = {}) {
      if (!tools.includes(name)) throw Error("Denied tool");
      const ret = await client.callTool({ name, arguments: args }, undefined, {
        timeout: 4000,
      });
      if (ret.isError) {
        if(ret.content?.[0]?.text==="Read limit reached")
          throw Object.assign(Error("MCP read limit reached"),{code:"MCP_LIMIT"});
        throw Error("MCP read failed");
      }
      const data = ret.content[0]?.text;
      if (!data || data.length > 24000) throw Error("Invalid response");
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed.rows) || parsed.rows.length > 30)
        throw Error("Invalid rows");
      return parsed;
    }
    return {
      read,
      ping: () => client.ping({ timeout: 4000 }),
      onDisconnect(fn) { client.onclose = fn; },
      close: () => client.close(),
      async overview() {
        const [traces, logs, metrics] = await Promise.all(
          tools.slice(0, 3).map((t) => read(t, { minutes: 15, limit: 10 })),
        );
        return { traces: traces.rows, logs: logs.rows, metrics: metrics.rows };
      },
    };
  } catch (err) {
    await client.close();
    throw err;
  }
}
module.exports = { connect };
