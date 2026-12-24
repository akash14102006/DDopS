"""Read Neo4j evidence through a bounded MCP client. Only match exact record references."""
import asyncio, os, json, sys, hashlib
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

TOOLS=("find_signals","inspect_signal","evidence_path")

def reference(x):
    stamp=x['observed_at'].replace('+00:00','Z')
    data=[x['service'],x['signal'],str(x['id']),stamp]
    return hashlib.sha256(json.dumps(data,separators=(',',':')).encode()).hexdigest()[:24]

async def investigate(rows):
    path=Path(__file__).resolve().parent.parent/'graph'/'agent_tools.py'
    env={k:os.environ[k] for k in ("GRAPH_SCOPE","GRAPH_HOME")}
    args=StdioServerParameters(command=sys.executable,args=[str(path)],env=env)
    async with stdio_client(args) as (r,w), ClientSession(r,w) as client:
        await client.initialize()
        if {t.name for t in (await client.list_tools()).tools}!=set(TOOLS):
            raise ValueError('Unexpected tools')
        called=[]
        async def call(name,**params):
            response=await client.call_tool(name,params)
            if response.isError:raise ValueError('No trusted evidence')
            called.append(name)
            return response.structuredContent or json.loads(response.content[0].text)
        for observation in rows[:3]:
            ref=reference(observation)
            result=await call(TOOLS[0],term=ref,only_findings=False,limit=12)
            match=next((n for n in result['signals'] if n['ref']==ref and n['kind'] in ('Span','Log','Metric','Error','Code','Heartbeat','Issue')),None)
            if not match:continue
            node=match['id']
            context=await call(TOOLS[1],node_id=node)
            if context['revision']!=result['revision']:continue
            edge=next((e for e in context['edges'] if node in (e['a'],e['b']) and e['mode']=='observed'),None)
            if not edge:continue
            path=await call(TOOLS[2],source_id=edge['a'],target_id=edge['b'])
            if path['revision']!=result['revision'] or not path['links']:continue
            link=path['links'][0]
            if link['mode']!='observed' or link['id']!=edge['id']:continue
            return dict(status="read",revision=result["revision"],calls=called,
                        ref=observation['ref'],graph_ref=ref,node=node,edge=link["id"],
                        relation=link["rel"],kinds=[n["kind"] for n in path["nodes"]])
        return dict(status='no_match',calls=called)

def graph_read(state):
    if not os.getenv("GRAPH_HOME") or os.getenv("GRAPH_SCOPE")!="ddops-local-signals-v1":
        return {"graph_read":{"status":"skipped"}}
    candidates=[x for x in [*state['findings'],*reversed(state['evidence'])]
                if x.get('signal') in ('trace','sql','log','metric','heartbeat','code')]
    if not candidates:return {"graph_read":{"status":"skipped"}}
    try:
        return {"graph_read":asyncio.run(asyncio.wait_for(investigate(candidates),timeout=20))}
    except Exception:
        return {"graph_read":{"status":"unavailable"}}
