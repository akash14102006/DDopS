// Optional isolated Neo4j Community instance. Use only if this machine has Docker.
const { spawnSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs"),
  path = require("node:path");
const home = path.resolve(
  process.env.GRAPH_HOME || path.join(__dirname, ".runtime"),
);
fs.mkdirSync(home, { recursive: true, mode: 0o700 });
const file = path.join(home, "local.password");
const label = "ddops.graph.local",
  name = "ddops-graph-neo4j";
function run(args, other = {}) {
  let result = spawnSync("docker", args, { encoding: "utf8", ...other });
  if (result.error || result.status !== 0)
    throw Error(
      "Docker unavailable or failed. Check Docker and the local container. " +
        (result.stderr || "").slice(0, 200),
    );
  return (result.stdout || "").trim();
}
run(["info", "--format", "{{.ServerVersion}}"]);
if (
  run([
    "ps",
    "-a",
    "--filter",
    "name=^/" + name + "$",
    "--format",
    "{{.Names}}",
  ]) === name
) {
  if (
    !fs.existsSync(file) ||
    run([
      "inspect",
      "--format",
      '{{index .Config.Labels "ddops.graph.local"}}',
      name,
    ]) !== "1"
  )
    throw Error(
      "Existing container does not match local setup. No changes made.",
    );
  run(["start", name]);
} else {
  if (!fs.existsSync(file))
    fs.writeFileSync(file, randomBytes(26).toString("hex"), {
      mode: 0o600,
      flag: "wx",
    });
  const pass = fs.readFileSync(file, "utf8").trim();
  run(
    [
      "run",
      "-d",
      "--name",
      name,
      "--label",
      label + "=1",
      "-p",
      "127.0.0.1:17687:7687",
      "-v",
      "ddops-graph-data:/data",
      "-e",
      "NEO4J_AUTH",
      "-e",
      "NEO4J_server_memory_heap_initial__size=256m",
      "-e",
      "NEO4J_server_memory_heap_max__size=512m",
      "-e",
      "NEO4J_server_memory_pagecache_size=128m",
      "-e",
      "NEO4J_dbms_usage__report_enabled=false",
      "neo4j:5.26-community",
    ],
    { env: { ...process.env, NEO4J_AUTH: "neo4j/" + pass }, stdio: "inherit" },
  );
}
process.env.NEO4J_URI = "bolt://127.0.0.1:17687";
process.env.NEO4J_USER = "neo4j";
process.env.NEO4J_PASSWORD = fs.readFileSync(file, "utf8").trim();
process.env.NEO4J_DATABASE = "neo4j";
require("./server.cjs");
