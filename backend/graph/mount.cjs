"use strict";
// Express-style route handler. Mount on /ops/graph after the host's session and CSRF middleware.
const { readFileSync } = require("node:fs"),
  { join } = require("node:path"),
  http = require("node:http");
module.exports = function graphProxy(authorize) {
  if (typeof authorize !== "function")
    throw Error("A host-side authorization check is required");
  const scope = process.env.GRAPH_SCOPE || "ddops-local";
  return async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const route = url.pathname;
      if (req.originalUrl?.split("?")[0].endsWith("/ops/graph")) {
        res.writeHead(308, { Location: "/ops/graph/" });
        res.end();
        return;
      }
      if (
        req.method !== "GET" ||
        !["/", "/style.css", "/app.js", "/api/graph", "/api/stream"].includes(
          route,
        )
      ) {
        res.writeHead(404);
        res.end();
        return;
      }
      if ((await authorize(req, scope)) !== true) {
        res.writeHead(403);
        res.end();
        return;
      }
      const reader = readFileSync(
        join(
          process.env.GRAPH_HOME || join(__dirname, ".runtime"),
          "reader.key",
        ),
        "utf8",
      ).trim();
      const client = http.get(
        {
          hostname: "127.0.0.1",
          port: Number(process.env.GRAPH_PORT || 8796),
          path: route,
          headers: { Authorization: "Bearer " + reader },
        },
        (response) => {
          res.writeHead(response.statusCode, response.headers);
          response.pipe(res);
        },
      );
      client.on("error", () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      // Refresh authorization on stream reconnect. Never forward user cookies or headers.
      const timer = setTimeout(() => {
        client.destroy();
        res.end();
      }, 30000);
      res.on("close", () => {
        clearTimeout(timer);
        client.destroy();
      });
    } catch {
      if (!res.headersSent) res.writeHead(503);
      res.end();
    }
  };
};
