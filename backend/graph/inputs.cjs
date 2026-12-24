"use strict";
const { DatabaseSync } = require("node:sqlite");
const { clean, hash } = require("./model.cjs");
const { existsSync } = require("node:fs");
const { join } = require("node:path");
function source(home, adapter) {
  const db = new DatabaseSync(join(home, "telemetry.db"));
  db.exec(
    "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS signal(ref TEXT PRIMARY KEY, at INTEGER,data TEXT);CREATE INDEX IF NOT EXISTS signal_time ON signal(at)",
  );
  const put = db.prepare("INSERT OR IGNORE INTO signal VALUES (?,?,?)");
  function add(batch) {
    const rows = batch.map(clean);
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const x of rows) {
        const data = JSON.stringify(x, Object.keys(x).sort());
        const ins = put.run(x.ref, Date.parse(x.observed_at), data);
        if (
          !ins.changes &&
          db.prepare("SELECT data FROM signal WHERE ref=?").get(x.ref).data !==
            data
        )
          throw Error("conflict");
      }
      db.exec("COMMIT");
      return rows.map((x) => x.ref);
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function read(hostedRuns) {
    const liveRefs=new Set();
    const sources = {},
      events = new Map(),
      cut = Date.now() - 86400000;
    let skipped = 0;
    function take(row) {
      if(adapter){
        const [main,...more]=adapter(row)
        if(!main)return
        const ref=accept(main)
        for(const x of more)accept(x)
        return ref
      }
      return accept(row)
    }
    function accept(row) {
      try {
        const x = clean(row);
        if (Date.parse(x.observed_at) < cut) return;
        if(!events.has(x.ref))events.set(x.ref, x);
        return x.ref;
      } catch {
        skipped++;
      }
    }
    function other(file, name, fn) {
      if (!file) {
        sources[name] = "off";
        return;
      }
      let c;
      try {
        if (!existsSync(file)) throw Error();
        c = new DatabaseSync(file, { readOnly: true });
        c.exec("PRAGMA query_only=ON;PRAGMA busy_timeout=400");
        fn(c);
        sources[name] = "read";
      } catch {
        sources[name] = "unavailable";
      } finally {
        c?.close();
      }
    }
    db.prepare("DELETE FROM signal WHERE at < ?").run(cut);
    for (const r of db
      .prepare("SELECT data FROM signal WHERE at>=? ORDER BY at DESC LIMIT 151")
      .all(cut))
      take(JSON.parse(r.data));
    other(process.env.GRAPH_OBSERVER_DB, "observer", (c) => {
      for (const r of c
        .prepare("SELECT * FROM (SELECT * FROM events WHERE ts>=? AND signal!='metric' ORDER BY ts DESC,id DESC LIMIT 131) UNION ALL SELECT * FROM (SELECT * FROM events WHERE ts>=? AND signal='metric' ORDER BY ts DESC,id DESC LIMIT 20)")
        .all(cut,cut)) {
        take({
          ...JSON.parse(r.payload),
          service: r.service,
          signal: r.signal,
          id: String(r.id),
          trace_id: r.trace_id,
          observed_at: new Date(r.ts).toISOString(),
        });
      }
    });
    other(process.env.GRAPH_AGENT_DB, "langgraph", (c) => {
      for (const r of c
        .prepare(
          "SELECT data FROM inputs WHERE at>=? ORDER BY at DESC LIMIT 151",
        )
        .all(new Date(cut).toISOString()))
        take(JSON.parse(r.data));
      if(adapter){
        // Keep records from the active run available to MCP while the model is working.
        // This never publishes a finding until the run emits a cited output.
        for(const row of c.prepare("SELECT json_extract(payload,'$.evidence') records FROM inbox JOIN runs USING(id) WHERE state='running' AND length(payload)<1500000 LIMIT 2").all()){
          const records=JSON.parse(row.records||"[]")
          for(const x of records.filter(x=>x.signal==="trace"||x.signal==="log"||x.signal==="sql").slice(0,12)){
            const ref=take(x)
            if(ref)liveRefs.add(ref)
          }
        }
      }
      const runs = c
        .prepare(
          "SELECT id,created,output FROM runs WHERE created>=? AND output IS NOT NULL AND length(output)<1500000 ORDER BY created DESC LIMIT 14",
        )
        .all(new Date(cut).toISOString());
      collect(runs, c);
    });
    if (hostedRuns) collect(hostedRuns);
    function collect(runs, c) {
      for (const run of runs) {
        const o = JSON.parse(run.output),
          mapping = new Map();
        for (const ev of o.evidence || []) {
          if (ev.signal === "delivery") continue;
          const id = take(ev);
          if (id) mapping.set(ev.ref, id);
        }
        function agent(role, field, verdict, refs) {
          if(field==="model"&&role!=="Judge")verdict="unverified_hypothesis"
          if(role==="Judge")verdict=o.report?.ai_assessment||"unverified"
          const selected = Array.from(
            new Set(refs.map((x) => mapping.get(x)).filter(Boolean)),
          ).slice(0, 12);
          const completed=adapter&&c&&c.prepare("SELECT at FROM events WHERE run=? AND node=? AND phase='finished' ORDER BY seq DESC LIMIT 1").get(run.id,field==='rules'?'correlation':role==='Diagnosis'?'diagnosis':role==='Judge'?'judge':'specialist')
          if (selected.length)
            take({
              id: hash(run.id, role, verdict),
              service: "langgraph",
              signal: "agent",
              observed_at: completed?.at || run.created,
              role,
              field,
              verdict,
              refs: selected,
              run: run.id,
            });
        }
        for (const kind of new Set((o.findings || []).map((f) => f.kind))) {
          agent(
            "Detector",
            "rules",
            kind,
            o.findings.filter((f) => f.kind === kind).map((f) => f.ref),
          );
        }
        for (const key of ["specialist", "ai", "judge"]) {
          const x = o[key];
          if (x?.status === "responded" && x.receipt && x.data?.refs?.length)
            agent(
              key === "ai"
                ? "Diagnosis"
                : key === "judge"
                  ? "Judge"
                  : (x.receipt.role || "Specialist"),
              "model",
              x.data.vote || "hypothesis",
              x.data.refs,
            );
        }
      }
    }
    const sorted = [...events.values()].sort(
      (a, b) =>
        Date.parse(b.observed_at) - Date.parse(a.observed_at) ||
        a.ref.localeCompare(b.ref),
    );
    // Keep evidence cited by recent agents in the bounded projection.
    const recent = sorted.filter((e) => e.signal === "agent").slice(0, 8);
    const refs = new Set([...liveRefs,...recent.flatMap((e) => [e.ref, ...e.refs])]);
    const citedTraces=new Set(sorted.filter(x=>refs.has(x.ref)&&x.trace_id).map(x=>x.trace_id))
    const near=sorted.filter(x=>!refs.has(x.ref)&&(citedTraces.has(x.trace_id)||x.signal==="metric"||x.signal==="sql"))
    const context=new Set(near.slice(0,32).map(x=>x.ref))
    const rows = [
      ...sorted.filter((x) => refs.has(x.ref)),
      ...near.slice(0,32),
      ...sorted.filter((x) => !refs.has(x.ref)&&!context.has(x.ref)),
    ].slice(0, 150);
    return { rows, sources, skipped, limited: sorted.length > 150 };
  }
  return { read, add, close: () => db.close() };
}
module.exports = { source };
