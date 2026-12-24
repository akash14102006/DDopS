"""Check MCP against a running DDopS graph, without writing events."""

import json


def payload(r):
    return r.structuredContent or json.loads(r.content[0].text)


import asyncio, sys, os
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main():
    args = StdioServerParameters(
        command=sys.executable,
        env={k:os.environ[k] for k in ("GRAPH_SCOPE","GRAPH_HOME","GRAPH_PORT") if k in os.environ},
        args=[str(Path(__file__).with_name("agent_tools.py").resolve())],
    )
    async with stdio_client(args) as (r, w), ClientSession(r, w) as client:
        await client.initialize()
        found = await client.list_tools()
        assert {x.name for x in found.tools} == {
            "find_signals",
            "inspect_signal",
            "evidence_path",
        }
        result = await client.call_tool("find_signals", {"only_findings": False})
        assert not result.isError, result.content
        items = payload(result)["signals"]
        print("Three MCP tools discovered. Read", len(items), "nodes.")
        if not items:
            return
        node = items[0]["id"]
        data = await client.call_tool("inspect_signal", {"node_id": node})
        assert not data.isError
        links = payload(data)["edges"]
        if not links:
            return
        edge = links[0]
        out = await client.call_tool(
            "evidence_path",
            {
                "source_id": edge["a"],
                "target_id": edge["b"],
                "include_assessments": True,
            },
        )
        assert not out.isError and payload(out)["links"][0]["id"] == edge["id"]
        print("MCP evidence path verified.")


if __name__ == "__main__":
    asyncio.run(main())
