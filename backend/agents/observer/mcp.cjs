"use strict";
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const {
  StdioServerTransport,
} = require("@modelcontextprotocol/sdk/server/stdio.js");
const { z } = require("zod");
const { query } = require("./store.cjs");
const server = new McpServer({ name: "ddops-observer", version: "1.0.0" });
const range = {
  minutes: z.number().int().min(1).max(1440).default(15),
  limit: z.number().int().min(1).max(30).default(5),
};
function expose(name, description, params, fn) {
  server.registerTool(
    name,
    {
      description,
      inputSchema: z.object(params).strict(),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        return { content: [{ type: "text", text: JSON.stringify(fn(args)) }] };
      } catch {
        return {
          isError: true,
          content: [{ type: "text", text: "Evidence store unavailable" }],
        };
      }
    },
  );
}
expose(
  "recent_traces",
  "Completed HTTP spans, durations and statuses.",
  range,
  (a) => query("trace", a.minutes, a.limit),
);
expose(
  "recent_logs",
  "Sanitized HTTP completion events with trace IDs.",
  range,
  (a) => query("log", a.minutes, a.limit),
);
expose(
  "recent_metrics",
  "Cumulative request totals by process run and result. Never sum snapshots.",
  range,
  (a) => query("metric", a.minutes, a.limit),
);
expose(
  "trace_evidence",
  "Correlate one observed trace with its logs over the last 24 hours.",
  { trace_id: z.string().regex(/^[0-9a-f]{32}$/) },
  (a) => query(null, 1440, 30, a.trace_id),
);
server.connect(new StdioServerTransport()).catch(() => {
  console.error("Cannot start MCP");
  process.exitCode = 1;
});
