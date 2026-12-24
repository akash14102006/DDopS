"""Isolated integration test. Uses real HTTP, OpenTelemetry, MCP and an empty SQLite database."""

import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import uuid
from datetime import timedelta
from pathlib import Path

import httpx

from evidence import Event, now, problems, select, summarize

here = Path(__file__).parent.resolve()


def run():
    with tempfile.TemporaryDirectory(dir=here / "observer") as temp:
        root = Path(temp)
        for file in ["mcp.cjs", "instrument.cjs", "store.cjs"]:
            shutil.copy(here / "observer" / file, root / file)
        env = dict(
            os.environ,
            DDOPS_MCP_SERVER=str(root / "mcp.cjs"),
            DDOPS_SERVICE="ddops-readiness",
            DDOPS_HOME=str(root / "home"),
            NODE_PATH=str(here / "observer" / "node_modules"),
            DDOPS_MODEL="",
            FEDEX_ENABLED="false",
        )
        node = subprocess.Popen(
            [
                "node",
                "-r",
                str(root / "instrument.cjs"),
                "-e",
                """
          const http = require('node:http');
          const app = http.createServer((req,res) => {
            res.writeHead(req.url==='/health'?200:404);
            res.end();
          });
          app.listen(0,'127.0.0.1',()=>console.log(app.address().port));
          """,
            ],
            env=env,
            stdout=subprocess.PIPE,
            text=True,
        )
        srv = None
        try:
            port = int(node.stdout.readline())
            with httpx.Client(
                base_url=f"http://127.0.0.1:{port}", trust_env=False
            ) as c:
                assert c.get("/health").status_code == 200
                assert c.get("/api/ops/overview").status_code == 404
            time.sleep(5.3)
            with httpx.Client(
                base_url="http://127.0.0.1:8791", trust_env=False, timeout=30
            ) as c:
                try:
                    c.get("/health")
                except httpx.ConnectError:
                    pass
                else:
                    raise RuntimeError("Stop the local sidecar before this test")
                srv = subprocess.Popen(
                    [sys.executable, str(here / "server.py")], env=env
                )
                for _ in range(100):
                    try:
                        assert c.get("/health").status_code == 401
                        break
                    except httpx.ConnectError:
                        time.sleep(0.2)
                c.headers["Authorization"] = (
                    "Bearer " + (root / "home" / "backend.key").read_text()
                )
                path = "/runs/"
                for _ in range(100):
                    cases = c.get("/runs").json()
                    if cases and cases[0]["state"] == "awaiting_review":
                        break
                    time.sleep(0.2)
                assert cases and cases[0]["kind"] == "auto", c.get("/health").text
                case = path + cases[0]["id"]
                detail = c.get(case).json()
                assert detail["state"] == "awaiting_review", c.get(
                    case + "/stream"
                ).text
                out = detail["output"]
                assert out["report"]["signals"] == ["client_error"]
                assert out["report"]["model_state"] == "no_model_configured"
                assert out["sections"]["trace"]["matched_logs"]
                assert (
                    out["sections"]["metric"]["count"]
                    and not out["sections"]["delivery"]["count"]
                )
                print(
                    "PASS automatic detection, HTTP, logs, counters, no AI claim, no delivery inference"
                )
                trace = out["findings"][0]["trace_id"]
                manual = c.post(
                    "/runs", json={"question": "What was observed?", "trace_id": trace}
                ).json()["run_id"]
                replay = c.get(path + manual + "/stream").text
                assert "awaiting_review" in replay
                assert "trace_evidence" in replay
                assert c.get(path + manual + "/stream?after=999999").text == ""
                assert (
                    c.get(path + manual).json()["output"]["findings"][0]["trace_id"]
                    == trace
                )
                print("PASS four MCP tools, trace lookup, event replay")
                sub = subprocess.run(
                    [
                        "node",
                        "-e",
                        """const api=require('./client.cjs'); api.recent().then(rows=>{if(!rows.length)process.exit(1)})""",
                    ],
                    cwd=here,
                    env=env,
                    check=True,
                )
                assert sub.returncode == 0
                decision = {
                    "reviewer": "test",
                    "choice": "reject",
                    "reason": "Isolated compatibility check",
                }
                assert c.post(case + "/review", json=decision).status_code == 202
                assert c.post(case + "/review", json=decision).status_code == 409
                c.get(case + "/stream")
                assert c.get(case).json()["output"]["review"]["executed"] is False
                print("PASS Node bridge, single-use review, no execution")
                with sqlite3.connect(":memory:") as db:
                    try:
                        db.execute("SELECT * FROM runs LIMIT 0")
                    except sqlite3.OperationalError as e:
                        code = e.sqlite_errorname
                # Separate test trace. Never attach the SQLite error to the unrelated HTTP request.
                event = {
                    "id": uuid.uuid4().hex,
                    "service": "isolated-schema-check",
                    "signal": "sql",
                    "trace_id": uuid.uuid4().hex,
                    "observed_at": now().isoformat(),
                    "sql_code": code,
                    "fingerprint": "schema_check",
                }
                assert c.post("/events", json=[event]).json()["inserted"] == 1
                assert c.post("/events", json=[event]).json()["inserted"] == 0
                assert (
                    c.post(
                        "/events", json=[dict(event, raw_sql="forbidden")]
                    ).status_code
                    == 422
                )
                case = (
                    path
                    + c.post(
                        "/runs",
                        json={
                            "question": "Which DB error?",
                            "trace_id": event["trace_id"],
                        },
                    ).json()["run_id"]
                )
                c.get(case + "/stream")
                assert c.get(case).json()["output"]["report"]["signals"] == [
                    "database_error"
                ]
                print(
                    "PASS SQLite error classification, idempotency and schema rejection"
                )
        finally:
            for proc in [srv, node]:
                if proc:
                    proc.terminate()
                    proc.wait(timeout=10)
            node.stdout.close()


def contracts():
    # Isolated unit contracts only, never written to any server or dashboard.
    t = now()

    def record(stage, offset):
        return Event(
            service="unit",
            signal="delivery",
            id=stage,
            parcel_hash="a" * 32,
            observed_at=t + timedelta(seconds=offset),
            stage=stage,
            due=t - timedelta(seconds=2) if offset < -2 else None,
        ).row()

    start = record("accepted", -10)
    end = record("delivered", -1)
    assert list(problems([], t.isoformat())) == []
    assert next(iter(problems([start], t.isoformat())))[0] == "missing_update"
    rows, candidates = select([end, start], t.isoformat(), parcel="a" * 32)
    assert not candidates and rows == [start, end]
    assert summarize("delivery", rows)["timelines"]["a" * 32][-1][1] == "delivered"
    print("PASS isolated deadline, empty source and out-of-order delivery contracts")


if __name__ == "__main__":
    contracts()
    run()
