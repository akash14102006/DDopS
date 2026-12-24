"use strict";
const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");
const fs = require("node:fs");
const dir = path.join(__dirname, ".local");
const file = path.join(dir, "evidence.sqlite");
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
    if (count++ % 100 === 0) prune.run(now - 86400000);
  };
}
function query(signal, minutes, limit, traceId) {
  if (!fs.existsSync(file)) return { state: "NO_DATA", rows: [] };
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA query_only=ON; PRAGMA busy_timeout=500;");
    const since = Date.now() - minutes * 60000;
    const rows = traceId
      ? db
          .prepare(
            "SELECT * FROM events WHERE trace_id=? AND ts>=? ORDER BY id DESC LIMIT ?",
          )
          .all(traceId, since, limit)
      : db
          .prepare(
            "SELECT * FROM events WHERE signal=? AND ts>=? ORDER BY id DESC LIMIT ?",
          )
          .all(signal, since, limit);
    return {
      state: rows.length ? "OBSERVED" : "NO_DATA",
      minutes,
      rows: rows.map(({ payload, ts, ...row }) => ({
        ...row,
        observed_at: new Date(ts).toISOString(),
        ...JSON.parse(payload),
      })),
    };
  } finally {
    db.close();
  }
}
module.exports = { writer, query };
