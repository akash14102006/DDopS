"""Loopback adapter for one trusted DDopS backend. No browser access."""

import asyncio
import json
import os
import secrets
import sqlite3
import uuid
from contextlib import asynccontextmanager, contextmanager, suppress
from datetime import timedelta
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse
from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.types import Command
from pydantic import BaseModel, ConfigDict, Field

from evidence import Event, Tag, Trace, now, read_mcp, select, stamp
from graph import build
import groq_client

for flag in (
    "LANGCHAIN_TRACING",
    "LANGCHAIN_TRACING_V2",
    "LANGSMITH_TRACING",
    "LANGSMITH_TRACING_V2",
):
    os.environ[flag] = "false"

base = Path(os.environ.get("DDOPS_HOME", Path(__file__).parent / ".runtime")).resolve()
base.mkdir(mode=0o700, parents=True, exist_ok=True)
key = base / "backend.key"
if not os.getenv("X_ZOHO_CATALYST_LISTEN_PORT") and not key.exists():
    with os.fdopen(os.open(key, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as f:
        f.write(secrets.token_urlsafe(40))
token = os.environ["DDOPS_SERVICE_KEY"] if os.getenv("X_ZOHO_CATALYST_LISTEN_PORT") else key.read_text().strip()
if len(token) < 32:
    raise RuntimeError("Invalid backend key")
service = os.getenv("DDOPS_SERVICE", "ddops-website")
health = {
    "fedex": "disabled",
    "mcp": "not_checked",
    "service": service,
    "model_configured": bool(os.getenv("DDOPS_MODEL")),
}
embedded = os.getenv("DDOPS_BRIDGE")=="1"
import itertools
class RunQueue(asyncio.PriorityQueue):
    def __init__(self):
        super().__init__(maxsize=32)
        self.order=itertools.count()
    def put_nowait(self,pair):
        run,arg=pair
        with db() as c:
            kind=c.execute('SELECT kind FROM runs WHERE id=?',(run,)).fetchone()[0]
        super().put_nowait((int(kind=='auto' and not isinstance(arg,Command)),next(self.order),pair))
queue = RunQueue()
scan_lock = asyncio.Lock()


@contextmanager
def local_db():
    c = sqlite3.connect(base / "runs.db", timeout=10)
    c.row_factory = sqlite3.Row
    try:
        with c:
            yield c
    finally:
        c.close()


def sqlite_saver():
    with local_db() as c:
        c.executescript("""
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS inbox(id TEXT PRIMARY KEY, payload TEXT, received TEXT);
    CREATE TABLE IF NOT EXISTS inputs(ref TEXT PRIMARY KEY,at TEXT,data TEXT);
    CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,created TEXT,state TEXT,kind TEXT,output TEXT);
    CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY, run TEXT, at TEXT,node TEXT,phase TEXT, detail TEXT);
    CREATE INDEX IF NOT EXISTS event_run ON events(run,seq);
    CREATE TABLE IF NOT EXISTS seen(ref TEXT PRIMARY KEY,run TEXT);
    """)
    return SqliteSaver(sqlite3.connect(base / "checkpoints.db", check_same_thread=False))


mode=os.getenv("DDOPS_STORAGE")
if mode=="postgres":
    if not embedded:
        raise RuntimeError("Postgres requires the authenticated web bridge")
    from pg_worker import Store
    store=Store()
    db=store.db
    saver=store.saver
elif mode or os.getenv("DDOPS_WORKER_POSTGRES"):
    raise RuntimeError("Ambiguous database selection")
else:
    db=local_db
    saver=sqlite_saver()

with db() as c:
    c.execute("UPDATE runs SET state='interrupted' WHERE state in ('queued','running')")
    c.execute(
        "DELETE FROM seen WHERE run IN (SELECT id FROM runs WHERE state='interrupted')"
    )


def emit(run, node, phase, detail):
    with db() as c:
        if node!='workflow' and phase=="started" and not authorized_run(run):
            raise PermissionError("Execution grant expired")
        if node!='workflow' and c.execute("SELECT 1 FROM runs WHERE id=? AND state='cancelled'",(run,)).fetchone():
            raise RuntimeError('Cancelled')
        c.execute(
            "INSERT INTO events(run,at,node,phase,detail) VALUES (?,?,?,?,?)",
            (run, stamp(), node, phase, json.dumps(detail)),
        )


graph = build(saver, emit)


class Ask(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    question: str = Field(min_length=1, max_length=400)
    trace_id: Trace | None = None
    parcel_hash: str | None = Field(default=None, pattern=r"^[a-f0-9]{32,64}$")


class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reviewer: Tag
    choice: Literal["approve", "reject", "send_back"]
    reason: str = Field(min_length=3, max_length=240)


def load(run):
    with db() as c:
        row = c.execute("SELECT * FROM runs WHERE id=?", (run,)).fetchone()
    if not row:
        raise HTTPException(404)
    return {**dict(row), "output": json.loads(row["output"] or "null")}


def authorized_run(run):
    if os.getenv("X_ZOHO_CATALYST_LISTEN_PORT"):
        import httpx
        try:
            response = httpx.post(
                "https://ddops-50049432039.development.catalystappsail.in/internal/run-access",
                headers={"Authorization": "Bearer " + token, "X-DDops-Run": run},
                timeout=6, follow_redirects=False, trust_env=False)
            return response.status_code == 200 and response.json().get("allowed") is True
        except (httpx.HTTPError, ValueError, AttributeError):
            return False
    path=os.getenv("DDOPS_AUTH_DB")
    if not path:
        return True
    from contextlib import closing
    import time
    now=int(time.time()*1000)
    with closing(sqlite3.connect(Path(path).resolve().as_uri()+"?mode=ro",uri=True,timeout=2)) as auth:
        row=auth.execute("""SELECT j.actor, s.expires, r.deadline, a.role, a.state, a.scope
            FROM ai_runs j LEFT JOIN run_access r ON r.run=j.id
            LEFT JOIN account_sessions s ON s.digest=r.session AND s.actor=j.actor
            LEFT JOIN accounts a ON a.id=j.actor AND a.revision=s.revision
            WHERE j.id=?""",(run,)).fetchone()
        if not row:
            return False
        return row[0]=="system" or bool(row[1] and row[1]>now and row[2]>now and
            row[3] in ("admin","reviewer") and row[4:] == ("active","local"))


def execute(run, arg):
    try:
        with db() as c:
            if not c.execute("UPDATE runs SET state='running' WHERE id=? AND state IN ('queued','interrupted')", (run,)).rowcount:
                return
        if not isinstance(arg,Command) and not authorized_run(run):
            raise PermissionError("Execution grant expired")
        out = graph.invoke(arg, {"configurable": {"thread_id": run}})
        if not isinstance(arg,Command) and not authorized_run(run):
            raise PermissionError("Execution grant expired")
        state = (
            "awaiting_review"
            if out.get("__interrupt__")
            else out.get("review", {}).get("choice", "complete")
        )
        if embedded and state=='complete' and out.get('ai',{}).get('status')!='responded':
            state='evidence_only'
        result = {k: v for k, v in out.items() if k not in ("__interrupt__", "packet")}
        with db() as c:
            if not c.execute(
                "UPDATE runs SET state=?,output=? WHERE id=? AND state='running'",
                (state, json.dumps(result), run),
            ).rowcount:
                return
            c.execute("INSERT INTO events(run,at,node,phase,detail) VALUES (?,?,?,?,?)",
                      (run,stamp(),"workflow",state,"{}"))
        groq_client.record_hosted(run,workflow=state)
    except Exception as e:  # noqa: BLE001 - isolate failures at the worker boundary
        with db() as c:
            c.execute("UPDATE runs SET state='failed' WHERE id=? AND state='running'", (run,))
            c.execute("DELETE FROM seen WHERE run=?", (run,))
        if load(run)['state']!='cancelled':
            emit(run, "workflow", "failed", {"type": type(e).__name__})
            groq_client.record_hosted(run,workflow="failed")


async def worker():
    while True:
        _,_,item = await queue.get()
        try:
            await asyncio.to_thread(execute, *item)
        finally:
            queue.task_done()


async def scan(ask=None):
    async with scan_lock:
        counts = {}
        try:
            rows, counts = await read_mcp(service, ask.trace_id if ask else None)
            health.pop("error_type", None)
            health.pop("scan_error", None)
            health.update(
                mcp="observed" if rows else "no_matching_data", last_success=stamp()
            )
        except Exception as exc:  # noqa: BLE001 - isolate failures at the worker boundary
            rows = []
            health.update(mcp="unavailable", error_type=type(exc).__name__)
        at = stamp()
        health.update(
            last_scan=at,
            tool_row_counts=counts,
            window_may_be_truncated=any(n >= 30 for n in counts.values()),
        )
        data = {r["ref"]: r for r in rows}
        cutoff = (now() - timedelta(minutes=15)).isoformat(timespec="milliseconds")
        with db() as c:
            for row in c.execute("SELECT data FROM inputs ORDER BY at DESC LIMIT 2000"):
                x = json.loads(row[0])
                if (
                    x["observed_at"] >= cutoff
                    or x["signal"] in ("delivery", "heartbeat")
                    or (ask and ask.trace_id and x.get("trace_id") == ask.trace_id)
                ):
                    data[x["ref"]] = x
            health["feed_may_be_truncated"] = (
                c.execute("SELECT count(*) FROM inputs").fetchone()[0] > 2000
            )
            rows, found = select(
                data.values(), at, ask and ask.trace_id, ask and ask.parcel_hash
            )
            if not ask:
                found = [
                    (k, x)
                    for k, x in found
                    if not c.execute(
                        "SELECT 1 FROM seen WHERE ref=?", (x["ref"],)
                    ).fetchone()
                ]
                if not found:
                    return None
                # Investigate one trace or one parcel per run. Additional candidates wait for the next scan.
                first = found[0][1]
                if first.get("trace_id") or first.get("parcel_hash"):
                    tr = first.get("trace_id") if not first.get("parcel_hash") else None
                    rows, _ = select(rows, at, tr, first.get("parcel_hash"))
                    refs = {x["ref"] for x in rows}
                    found = [(k, x) for k, x in found if x["ref"] in refs]
                    if tr:
                        rows += [
                            x
                            for x in data.values()
                            if x["signal"] == "metric"
                            and x["service"] == first["service"]
                            and x["ref"] not in refs
                        ]
                else:
                    rows = [first]
                    found = found[:1]
            if queue.full():
                raise HTTPException(429)
            run = uuid.uuid4().hex
            findings = [dict(x, kind=k) for k, x in found]
            if not ask:
                c.executemany(
                    "INSERT OR IGNORE INTO seen VALUES (?,?)",
                    [(x["ref"], run) for x in findings],
                )
            c.execute(
                "INSERT INTO runs VALUES (?,?, 'queued',?,NULL)",
                (run, at, "manual" if ask else "auto"),
            )
        emit(run, "sources", "read", dict(health))
        queue.put_nowait(
            (
                run,
                {
                    "run_id": run,
                    "question": ask.question
                    if ask
                    else "Assess the flagged observations and identify the next check.",
                    "as_of": at,
                    "evidence": sorted(rows, key=lambda x: x["observed_at"]),
                    "sources": dict(health),
                    "findings": findings,
                },
            )
        )
        return run


async def monitor():
    while True:
        try:
            await scan()
        except Exception as e:  # noqa: BLE001 - isolate failures at the worker boundary
            health["scan_error"] = type(e).__name__
        await asyncio.sleep(15)


@asynccontextmanager
async def lifespan(app):
    global queue
    queue=RunQueue()
    tasks = [asyncio.create_task(worker())]
    if embedded and os.getenv('DDOPS_PARENT_WATCH')=='1':
        import threading
        def parent_watch():
            import sys
            if sys.stdin.buffer.read(1)==b'':
                os._exit(0)
        threading.Thread(target=parent_watch,daemon=True).start()
    if not embedded:
        tasks.append(asyncio.create_task(monitor()))
    else:
        with db() as c:
            interrupted=c.execute("SELECT id,payload FROM inbox JOIN runs USING(id) WHERE state='interrupted' ORDER BY received").fetchall()
        for item in interrupted:
            arg=json.loads(item['payload'])
            await queue.put((item['id'],Command(resume=arg['resume']) if 'resume' in arg else arg))
    try:
        yield
    finally:
        for t in tasks:
            t.cancel()
        for t in tasks:
            with suppress(asyncio.CancelledError):
                await t


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def protect(request: Request, call_next):
    if "origin" in request.headers or not secrets.compare_digest(
        request.headers.get("authorization", "").encode(), ("Bearer " + token).encode()
    ):
        return JSONResponse({"error": "Unauthorized"}, status_code=401)
    if embedded and request.headers.get("x-ddops-gateway"):
        try:
            groq_client.unlock_provider(request.headers["x-ddops-gateway"])
        except Exception:
            return JSONResponse({"error": "Service configuration unavailable"}, status_code=503)
    if request.method == "POST":
        length = request.headers.get("content-length", "")
        if not length and os.getenv("X_ZOHO_CATALYST_LISTEN_PORT"):
            # AppSail forwards chunked POSTs. Bound bytes before FastAPI parses JSON.
            body = bytearray()
            async for chunk in request.stream():
                if len(body) + len(chunk) > 65536:
                    return JSONResponse({"error": "Size limit"}, status_code=413)
                body.extend(chunk)
            # Starlette's BaseHTTPMiddleware replays the cached body to call_next.
            request._body = bytes(body)
        elif not length.isdecimal() or len(length) > 6 or int(length) > 65536:
            return JSONResponse({"error": "Size limit"}, status_code=413)
    res = await call_next(request)
    res.headers["cache-control"] = "no-store"
    return res


@app.post("/llm")
def llm_query(filters:dict):
    if not embedded:raise HTTPException(403)
    import observatory
    try:return observatory.query(filters)
    except (ValueError,TypeError,OverflowError):raise HTTPException(422,"Invalid query")

@app.get("/health")
def get_health():
    with db() as c:
        receipts=c.execute("""SELECT count(*) calls,
            sum(json_extract(detail,'$.receipt.input_tokens')) prompt,
            sum(json_extract(detail,'$.receipt.output_tokens')) completion,
            sum(json_extract(detail,'$.receipt.output_tokens') IS NULL) unknown
            FROM events WHERE phase='finished' AND json_type(detail,'$.receipt')='object'
            AND coalesce(json_extract(detail,'$.receipt.model'),'') != 'groq/openai/gpt-oss-20b'""").fetchone()
        oldest=c.execute("SELECT min(created) FROM runs WHERE state='queued'").fetchone()[0]
    return {**health, "groq":groq_client.usage(), "queue": queue.qsize(),"oldest":oldest,"usage":dict(receipts)}


@app.post("/events")
def ingest(items: list[Event]):
    if not 1 <= len(items) <= 100:
        raise HTTPException(422)
    with db() as c:
        for item in items:
            if embedded and (item.signal not in ('delivery','heartbeat') or item.service!=os.getenv('DDOPS_DISPATCH_SOURCE') or 'fedex' in item.service.lower()):
                raise HTTPException(403)
            x = item.row()
            encoded = json.dumps(x, sort_keys=True)
            old = c.execute(
                "SELECT data FROM inputs WHERE ref=?", (x["ref"],)
            ).fetchone()
            if old and old[0] != encoded:
                raise HTTPException(409, "Conflicting reference")
            c.execute(
                "INSERT OR IGNORE INTO inputs VALUES (?,?,?)",
                (x["ref"], x["observed_at"], encoded),
            )
        return {"inserted": c.total_changes}


@app.post("/runs", status_code=202)
async def start(ask: Ask):
    if embedded:
        raise HTTPException(403)
    return {"run_id": await scan(ask)}


@app.get("/runs")
def runs():
    with db() as c:
        return [
            dict(x)
            for x in c.execute(
                "SELECT id,created,state,kind FROM runs ORDER BY created DESC LIMIT 100"
            )
        ]


@app.get("/runs/{run}")
def detail(run: str):
    return load(run)


@app.get("/runs/{run}/stream")
async def stream(run: str, after: int = 0, last_event_id: int = Header(default=0)):
    load(run)

    async def replay():
        seq = max(after, last_event_id)
        for _ in range(600):
            with db() as c:
                events = c.execute(
                    "SELECT * FROM events WHERE run=? AND seq>? ORDER BY seq",
                    (run, seq),
                ).fetchall()
            for e in events:
                seq = e["seq"]
                yield f"id: {seq}\ndata: {json.dumps({**dict(e), 'detail': json.loads(e['detail'])})}\n\n"
            if load(run)["state"] not in ("queued", "running") and not events:
                break
            await asyncio.sleep(0.25)

    return StreamingResponse(replay(), media_type="text/event-stream")


@app.post("/runs/{run}/review", status_code=202)
async def review(run: str, decision: Decision):
    if queue.full():
        raise HTTPException(429)
    with db() as c:
        changed = c.execute(
            "UPDATE runs SET state='queued' WHERE id=? AND state='awaiting_review'",
            (run,),
        ).rowcount
        if not changed:
            raise HTTPException(409, "Not pending")
        if embedded:
            c.execute("UPDATE inbox SET payload=? WHERE id=?",(json.dumps({"resume":decision.model_dump()}),run))
    emit(run, "human", "submitted", {"choice":decision.choice})
    queue.put_nowait((run, Command(resume=decision.model_dump())))
    return {"run_id": run, "executed": False}


class HostRun(BaseModel):
    id: Trace
    question: str = Field(min_length=1,max_length=400)
    records: list[Event] = Field(max_length=110)
    sources: dict
    kind: Literal["manual","auto"]
    as_of: str

@app.post("/host",status_code=202)
async def host_run(data:HostRun):
    if not embedded:
        raise HTTPException(403)
    with db() as c:
        if c.execute("SELECT 1 FROM runs WHERE id=?",(data.id,)).fetchone():
            return {"run_id":data.id}
        if queue.full():
            raise HTTPException(429)
        rows=[r.row() for r in data.records]
        rows,found=select(rows,data.as_of)
        args=dict(run_id=data.id,question=data.question,as_of=data.as_of,evidence=rows,
                  sources=data.sources,findings=[dict(x,kind=k) for k,x in found])
        c.execute("INSERT INTO inbox VALUES(?,?,?)",(data.id,json.dumps(args),stamp()))
        c.execute("INSERT INTO runs VALUES(?,?,'queued',?,NULL)",(data.id,data.as_of,data.kind))
    emit(data.id,"planner","queued",{"observations":len(rows)})
    queue.put_nowait((data.id,args))
    return {"run_id":data.id}

@app.post("/runs/{run}/cancel")
async def cancel(run:str):
    with db() as c:
        if not c.execute("UPDATE runs SET state='cancelled' WHERE id=? AND state IN ('running','queued')",(run,)).rowcount:
            raise HTTPException(409)
    emit(run,"workflow","cancelled",{})
    return {"state":"cancelled"}

@app.get("/runs/{run}/history")
def history(run:str):
    with db() as c:
        return [{**dict(e),"detail":json.loads(e["detail"])} for e in c.execute("SELECT * FROM events WHERE run=? ORDER BY seq",(run,))]

@app.get("/journeys")
def journeys():
    with db() as c:
        return [json.loads(x[0]) for x in c.execute("SELECT data FROM inputs WHERE json_extract(data,'$.signal') IN ('delivery','heartbeat') AND json_extract(data,'$.service')=? ORDER BY at DESC LIMIT 2000",(os.getenv('DDOPS_DISPATCH_SOURCE'),))]

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("DDOPS_AGENT_PORT","8791")), access_log=False)
