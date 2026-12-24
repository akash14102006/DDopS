"""Local, single-workspace read-only MCP tools for DDopS agents."""

from pathlib import Path
import os, re, json
from urllib.request import Request, build_opener, ProxyHandler, HTTPRedirectHandler
from collections import deque
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("DDopS signal graph")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def read(route):
    home = Path(os.getenv("GRAPH_HOME", Path(__file__).resolve().parent / ".runtime"))
    if os.getenv("GRAPH_SCOPE")=="ddops-local-signals-v1":
        import time
        g=json.loads((home/"snapshot.json").read_text(encoding="utf8"))
        if (g.get("scope")!=os.environ["GRAPH_SCOPE"] or g.get("status")!="connected"
             or not 0<=time.time()*1000-g.get("readAt",0)<25000):
            raise ValueError("Graph unavailable or stale")
        if route=="graph":
            return g
        focus=route.removeprefix("context?id=")
        check(focus)
        if not any(n["id"]==focus for n in g["nodes"]):
            raise ValueError("Unknown signal")
        ids={focus}
        edges=[]
        for _ in range(3):
            frontier=ids.copy()
            for e in g["edges"]:
                if len(edges)>=24 or len(ids)>=20:break
                if (e["a"] in frontier or e["b"] in frontier) and e not in edges:
                    ids.update((e["a"],e["b"]))
                    edges.append(e)
        return dict(status=g["status"],revision=g["revision"],focus=focus,
                    nodes=[n for n in g["nodes"] if n["id"] in ids],edges=edges)
    key = (home / "reader.key").read_text().strip()
    port = int(os.getenv("GRAPH_PORT", "8796"))
    req = Request(
        f"http://127.0.0.1:{port}/api/{route}",
        headers={"Authorization": "Bearer " + key},
    )
    with build_opener(ProxyHandler({}), NoRedirect()).open(req, timeout=5) as r:
        g = json.load(r)
    if g["status"] != "connected":
        raise ValueError("Graph unavailable or stale")
    return g


def slim(n):
    return {k: n[k] for k in ("id", "kind", "label", "source", "at", "state", "ref")}


def check(node):
    if not re.fullmatch("[0-9a-f]{24}", node):
        raise ValueError("Invalid node ID")


@mcp.tool()
def find_signals(term: str = "", only_findings: bool = True, limit: int = 8) -> dict:
    """Find recent errors, issues and agent findings, or search all signals. Times are UTC epoch milliseconds."""
    g = read("graph")
    results = [
        slim(x)
        for x in g["nodes"]
        if (not only_findings or x["state"] in ("candidate", "flagged", "failed"))
        and term[:96].lower() in json.dumps(x).lower()
    ]
    return {
        "revision": g["revision"],
        "limited": g["limited"],
        "read_at": g["readAt"],
        "signals": results[: max(1, min(limit, 20))],
    }


@mcp.tool()
def inspect_signal(node_id: str) -> dict:
    """Read up to three hops. Follow CITES to original records. Assessments are unverified."""
    check(node_id)
    return read("context?id=" + node_id)


@mcp.tool()
def evidence_path(
    source_id: str, target_id: str, include_assessments: bool = False
) -> dict:
    """Shortest connected path within six hops, traversable in either direction. Connectivity alone cannot prove causality."""
    check(source_id)
    check(target_id)
    g = read("graph")
    nodes = {x["id"]: x for x in g["nodes"]}
    if not {source_id, target_id} <= nodes.keys():
        raise ValueError("Graph changed or unknown node")
    adj = {}
    for edge in g["edges"]:
        if not include_assessments and edge["mode"] != "observed":
            continue
        a, b = edge["a"], edge["b"]
        adj.setdefault(a, []).append((b, edge))
        adj.setdefault(b, []).append((a, edge))
    queue = deque([([source_id], [])])
    seen = {source_id}
    while queue:
        path, links = queue.popleft()
        if path[-1] == target_id:
            return {
                "revision": g["revision"],
                "nodes": [slim(nodes[i]) for i in path],
                "links": links,
            }
        if len(links) >= 6:
            continue
        for neighbor, edge in adj.get(path[-1], []):
            if neighbor not in seen:
                seen.add(neighbor)
                queue.append((path + [neighbor], links + [edge]))
    return {"revision": g["revision"], "nodes": [], "links": []}


if __name__ == "__main__":
    mcp.run(transport="stdio")
