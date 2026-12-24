"use strict";
const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");
const fs = require("node:fs");
const directory = process.env.DDOPS_STORE || ".local";
if (!/^(?:\.local|\.starter|\.verify-[a-f0-9]{16})$/.test(directory)) throw Error("Invalid evidence directory");
const dir = path.join(__dirname, directory);
const file = path.join(dir, "evidence.sqlite");
const listeners = new Set();
function onLog(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}
function writer() {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=500; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY, ts INTEGER, service TEXT, signal TEXT, trace_id TEXT, payload TEXT
    );
    CREATE INDEX IF NOT EXISTS by_signal ON events(signal,ts);
    CREATE INDEX IF NOT EXISTS by_trace ON events(trace_id);`);
  const add = db.prepare(
    "INSERT INTO events(ts,service,signal,trace_id,payload) VALUES(?,?,?,?,?)",
  );
  const prune = db.prepare(
    "DELETE FROM events WHERE ts < ? OR id <= (SELECT max(id)-12000 FROM events)",
  );
  let count = 0;
  return (name, signal, trace, data) => {
    const now = Date.now();
    add.run(now, name, signal, trace, JSON.stringify(data));
    if (signal === "log") for (const callback of listeners) callback();
    if (count++ % 100 === 0) prune.run(now - 86400000);
  };
}
function query(signal, minutes, limit, traceId, filter = {}) {
  if (!fs.existsSync(file)) return { state: "NO_DATA", rows: [] };
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA query_only=ON; PRAGMA busy_timeout=500;");
    const since = Date.now() - minutes * 60000;
    const clauses = [], params = [];
    for (const key of ["service","kind","run","metric"]) {
      if (!filter[key]) continue;
      clauses.push(key === "service" ? "service=?" : "json_extract(payload,'$."+key+"')=?");
      params.push(filter[key]);
    }
    if (filter.anomalous) clauses.push("json_extract(payload,'$.category') != 'none'");
    const where = clauses.length ? " AND "+clauses.join(" AND ") : "";
    const rows = traceId
      ? db
          .prepare(
            "SELECT * FROM events WHERE trace_id=? AND ts>=? ORDER BY id DESC LIMIT ?",
          )
          .all(traceId, since, limit)
      : db
          .prepare(
            "SELECT * FROM events WHERE signal=? AND ts>=?"+where+" ORDER BY id DESC LIMIT ?",
          )
          .all(signal, since, ...params, limit);
    return {
      state: rows.length ? "OBSERVED" : "NO_DATA",
      minutes,
      rows: rows.map(require("./evidence.cjs").decode),
    };
  } finally {
    db.close();
  }
}
// Trusted server cursor. Never accept a path or SQL from an HTTP client.
function page(after){
 if(!fs.existsSync(file))return []
 const db=new DatabaseSync(file,{readOnly:true})
 try{
  db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=500')
  return db.prepare('SELECT * FROM events WHERE id>? ORDER BY id LIMIT 256').all(after).map(require('./evidence.cjs').decode)
 }finally{db.close()}
}
module.exports = { writer, query, page, onLog };
