"use strict";
const neo = require("neo4j-driver");
const { hash, project } = require("./model.cjs");
const kinds = [
  "Service",
  "API",
  "Span",
  "Trace",
  "Log",
  "Error",
  "Metric",
  "Database",
  "Code",
  "Issue",
  "Server",
  "Heartbeat",
  "Agent",
  "Finding",
];
const rels = [
  "RUNS_ON",
  "EXPOSES",
  "HANDLED",
  "CONTAINS",
  "RETURNED",
  "LOGGED",
  "MEASURED",
  "QUERIED",
  "REPORTED",
  "REFERENCES",
  "RAISED",
  "EMITTED",
  "FLAGGED",
  "CITES",
  "PARENT_OF",
];
function open() {
  const {
    NEO4J_URI: uri = "bolt://127.0.0.1:7687",
    NEO4J_USER: user = "neo4j",
    NEO4J_PASSWORD: pass,
    NEO4J_DATABASE: database = "neo4j",
    GRAPH_SCOPE: scope = "ddops-local",
  } = process.env;
  if (!pass || !/^[\w.-]{1,50}$/.test(scope))
    throw Error("Set NEO4J_PASSWORD and use a valid GRAPH_SCOPE.");
  if (
    !/^(bolt|neo4j)\+s:\/\//.test(uri) &&
    !/^(bolt|neo4j):\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(uri)
  )
    throw Error("Use loopback or a TLS-protected Neo4j URI.");
  const driver = neo.driver(uri, neo.auth.basic(user, pass), {
    disableLosslessIntegers: true,
    maxConnectionPoolSize: 5,
    connectionTimeout: 3500,
    maxTransactionRetryTime: 2000,
  });
  const session = () => driver.session({ database });
  const config = { timeout: 7000 };
  let revision;
  async function setup() {
    const s = session();
    try {
      await s.run(
        "CREATE CONSTRAINT ddops_signal_v1 IF NOT EXISTS FOR (n:DDopsSignal) REQUIRE (n.scope,n.id) IS UNIQUE",
        {},
        config,
      );
    } finally {
      await s.close();
    }
  }
  async function sync(events) {
    const g = project(events),
      rev = hash(g);
    const s = session();
    try {
      if (revision !== rev)
        await s.executeWrite(async (tx) => {
          // Labels and types come from the fixed vocabulary, never request values.
          for (const kind of kinds) {
            const rows = g.nodes.filter((n) => n.kind === kind);
            if (rows.length)
              await tx.run(
                "UNWIND $rows AS row MERGE (n:DDopsSignal {scope:$scope,id:row.id}) SET n += row, n.version=$rev SET n:" +
                  kind,
                { scope, rows, rev },
              );
          }
          for (const rel of rels) {
            const rows = g.edges.filter((e) => e.rel === rel);
            if (rows.length)
              await tx.run(
                "UNWIND $rows AS row MATCH (a:DDopsSignal {scope:$scope,id:row.a}), (b:DDopsSignal {scope:$scope,id:row.b}) MERGE (a)-[r:" +
                  rel +
                  " {id:row.id,scope:$scope}]->(b) SET r += row,r.version=$rev",
                { scope, rows, rev },
              );
          }
          await tx.run(
            "MATCH (:DDopsSignal {scope:$scope})-[r {scope:$scope}]->(:DDopsSignal {scope:$scope}) WHERE r.version <> $rev DELETE r",
            { scope, rev },
          );
          await tx.run(
            "MATCH (n:DDopsSignal {scope:$scope}) WHERE n.version <> $rev AND NOT (n)--() DELETE n",
            { scope, rev },
          );
        }, config);
      const result = await s.executeRead(async (tx) => {
        const nodes = (
          await tx.run(
            "MATCH (n:DDopsSignal {scope:$scope,version:$rev}) RETURN properties(n) AS n ORDER BY n.at DESC,n.id LIMIT 1500",
            { scope, rev },
          )
        ).records.map((x) => x.get("n"));
        const edges = (
          await tx.run(
            "MATCH (a:DDopsSignal {scope:$scope,version:$rev})-[r {scope:$scope,version:$rev}]->(b:DDopsSignal {scope:$scope,version:$rev}) RETURN properties(r) AS link ORDER BY r.id LIMIT 3000",
            { scope, rev },
          )
        ).records.map((x) => x.get("link"));
        if (
          nodes.length !== g.nodes.length ||
          edges.length !== g.edges.length
        ) {
          revision = null;
          throw Error("Projection count mismatch");
        }
        for (const n of nodes) {
          if (!kinds.includes(n.kind) || !/^[0-9a-f]{24}$/.test(n.id))
            throw Error("Invalid node");
          delete n.scope;
          delete n.version;
          n.fields = JSON.parse(n.fields);
        }
        for (const l of edges) {
          if (!rels.includes(l.rel) || !/^[0-9a-f]{24}$/.test(l.id))
            throw Error("Invalid edge");
          delete l.scope;
          delete l.version;
        }
        return { nodes, edges, revision: rev };
      }, config);
      revision = rev;
      return result;
    } finally {
      await s.close();
    }
  }
  return {
    sync,
    setup,
    close: () => driver.close(),
    scope,
    async probe() {
      const s = session();
      try {
        const result = await s.run(
          "MATCH (n:DDopsSignal {scope:$scope}) RETURN count(n) AS count",
          { scope },
          config,
        );
        return result.records[0].get("count");
      } finally {
        await s.close();
      }
    },
  };
}
module.exports = { open, kinds, rels };
