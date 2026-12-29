"""Local sign-in boundary through MCP and Qwen. Use only with the local DDopS server."""
import asyncio
import json
import os
import tempfile
from pathlib import Path
from uuid import uuid4

import httpx
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from evidence import Event, select, stamp

async def read():
    script = Path(__file__).resolve().parents[1] / "observer" / "mcp.cjs"
    async with stdio_client(StdioServerParameters(command="node", args=[str(script)])) as streams:
        async with ClientSession(*streams) as client:
            await client.initialize()
            tools = {t.name for t in (await client.list_tools()).tools}
            assert {"recent_traces", "trace_evidence"} <= tools

            async def fetch(tool, **params):
                data = await client.call_tool(tool, params)
                assert not data.isError
                return json.loads(data.content[0].text)["rows"]

            before = stamp()
            async with httpx.AsyncClient(trust_env=False) as http:
                response = await http.get("http://127.0.0.1:8787/api/me")
                assert response.status_code == 401
            for _ in range(15):
                await asyncio.sleep(.4)
                spans = await fetch("recent_traces", service="ddops-website", minutes=1, limit=12, kind="http")
                matches = [x for x in spans if x["operation"]=="api.me" and x["status"]==401
                           and x["observed_at"].replace("Z","+00:00") >= before]
                if matches:
                    trace = matches[0]["trace_id"]
                    rows = await fetch("trace_evidence", trace_id=trace)
                    selected = [Event.model_validate({
                        **{k:v for k,v in x.items() if k in Event.model_fields},
                        "id": str(x["id"]), "group": x["operation"], "parent": x.get("parent_id")
                    }).row()
                                for x in rows if x.get("operation")=="api.me" and x.get("status")==401
                                and x.get("trace_id")==trace and x["signal"] in ("trace","log")]
                    if {x["signal"] for x in selected}=={"trace","log"}:
                        return selected
            raise RuntimeError("No matching fresh MCP trace and log")

def check():
    from graph import build
    from langgraph.checkpoint.memory import InMemorySaver

    rows = asyncio.run(read())
    now = stamp()
    observations, flags = select(rows, now)
    run = uuid4().hex
    graph = build(InMemorySaver(), lambda *args: None)
    result = graph.invoke(dict(run_id=run, as_of=now, question="What does the observed response establish?",
        sources={"model":"embedded-qwen","agent":"trace"}, evidence=observations,
        findings=[dict(x,kind=k) for k,x in flags]), config={"configurable":{"thread_id":run}})
    for stage in ("specialist","ai","judge"):
        output = result[stage]
        receipt = output.get("receipt", {})
        print(stage, output["status"], {k:receipt.get(k) for k in ("input_tokens","output_tokens","elapsed_ms")})
        assert output["status"]=="responded"
        assert set(output["data"]["refs"]) <= {x["ref"] for x in rows}
    assert result["report"]["signals"]==["client_error"]
    assert result["report"]["review_required"] and result.get("__interrupt__")
    print("PASS loopback HTTP 401, MCP trace and log, cited local inference, paused for review")

if __name__=="__main__":
    with tempfile.TemporaryDirectory() as home:
        os.environ["DDOPS_HOME"]=home
        os.environ.pop("GRAPH_HOME",None)
        check()
