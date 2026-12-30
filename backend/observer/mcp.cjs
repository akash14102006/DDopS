"use strict";
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const {
  StdioServerTransport,
} = require("@modelcontextprotocol/sdk/server/stdio.js");
const { z } = require("zod");
const { query } = require("./store.cjs");
const server = new McpServer({ name: "ddops-observer", version: "1.0.0" });
let next = 0, budget = 0;
const range = {
  service: z.enum(["ddops-website","local-monitor"]).optional(),
  run: z.string().regex(/^[a-f0-9]{8}$/).optional(),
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
        if (Date.now() >= next) { next = Date.now()+60000; budget = 120; }
        if (budget <= 0) {
          return {isError:true,content:[{type:"text", text:"Read limit reached"}]};
        }
        budget--;
        const text = JSON.stringify(fn(args));
        if (text.length > 24000) throw Error();
        console.error(JSON.stringify({tool:name,at:Date.now(),outcome:"read"}));
        return { content: [{ type: "text", text }] };
      } catch {
        console.error(JSON.stringify({tool:name,at:Date.now(),outcome:"denied"}));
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
  {...range, kind:z.enum(["http","database","worker","external"]).optional(), anomalous:z.boolean().optional()},
  (a) => query("trace", a.minutes, a.limit, null, a),
);
expose(
  "recent_logs",
  "Sanitized HTTP completion events with trace IDs.",
  range,
  (a) => query("log", a.minutes, a.limit, null, a),
);
expose(
  "recent_metrics",
  "Cumulative request totals by process run and result. Never sum snapshots.",
  {...range, metric:z.enum(["website.volume","website.errors","website.requests"]).optional()},
  (a) => query("metric", a.minutes, a.limit, null, a),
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
