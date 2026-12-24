import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'
import {connect} from '../observer/connector.cjs'
const link=new URL(readFileSync('data/sign-in.txt','utf8').trim()),origin=link.origin
assert.equal(origin,'http://127.0.0.1:8787')
const r=await fetch(origin+'/api/session',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+link.hash.slice(7)},redirect:'error'})
assert.equal(r.status,204)
const headers={Origin:origin,Cookie:r.headers.get('set-cookie').split(';')[0]}
const get=(path,opts={})=>fetch(origin+path,{headers,redirect:'error',...opts})
const graph='/ops/graph/'
for(const key of ['','api/graph','app.js','style.css','api/stream']){
 assert.equal((await get(graph+key,{headers:{}})).status,403)
 assert.equal((await get(graph+key,{headers:{...headers,Origin:'https://example.invalid'}})).status,403)
}
assert.equal((await get(graph+'api/graph',{method:'POST'})).status,405)
assert.equal((await get(graph+'api/check')).status,404)
assert.equal((await get(graph+'reader.key')).status,404)
const stream=await get(graph+'api/stream',{signal:AbortSignal.timeout(120000)})
assert.equal(stream.status,200)
const reader=stream.body.pipeThrough(new TextDecoderStream()).getReader()
let text=''
async function read(){
 while(!text.includes('\n\n')){const r=await reader.read();if(r.done)throw Error('stream ended');text+=r.value}
 const i=text.indexOf('\n\n'),msg=text.slice(0,i);text=text.slice(i+2)
 return msg.startsWith('data: ')?JSON.parse(msg.slice(6)):read()
}
let s=await read()
while(s.status!=='connected')s=await read()
const before=s.revision
const t=Date.now()
const overview=await get('/api/ops/overview')
assert.equal(overview.status,200)
await overview.json()
let tr
do{
 s=await read()
 tr=s.nodes.find(n=>n.kind==='Span'&&n.at>=t&&n.fields.status===200&&s.nodes.some(m=>m.kind==='Log'&&m.fields.span_id===n.fields.span_id))
}while(!tr&&Date.now()-t<50000)
assert.ok(tr);assert.notEqual(s.revision,before)
const trace=tr.fields.trace_id
const client=await connect()
try{
 const evidence=(await client.read('trace_evidence',{trace_id:trace})).rows
 assert.ok(evidence.some(x=>x.operation==='api.ops.overview'&&x.signal==='trace'&&x.span_id===tr.fields.span_id))
 assert.ok(evidence.some(x=>x.event==='request.finished'&&x.span_id===tr.fields.span_id))
 const child=evidence.find(x=>x.kind==='database'&&x.parent_id===tr.fields.span_id)
 assert.ok(child)
 const span=s.nodes.find(n=>n.kind==='Span'&&n.fields.span_id===child.span_id)
 assert.ok(s.edges.some(e=>e.a===tr.id&&e.b===span.id&&e.rel==='PARENT_OF'))
 assert.ok(s.edges.some(e=>e.a===span.id&&e.rel==='QUERIED'))
 const root=s.nodes.find(n=>n.kind==='Trace'&&n.fields.trace_id===trace)
 assert.ok(s.edges.some(e=>e.a===root.id&&e.rel==='REFERENCES'))
 assert.ok(s.nodes.some(n=>n.kind==='Metric'))
 const proof={trace,span:tr.fields.span_id,child:child.span_id,revision:s.revision,before,at:tr.at,sources:s.sources,skipped:s.skipped,scope:s.scope,nodes:s.nodes.length,edges:s.edges.length}
 writeFileSync('data/graph3d/verification.json',JSON.stringify(proof,null,2))
 console.log(proof)
}finally{await client.close()}
assert.equal((await get('/api/logout',{method:'POST'})).status,204)
while(!(await reader.read()).done){}
assert.equal((await get(graph+'api/graph')).status,403)
console.log('Graph authorization, SSE update, MCP correlation, revocation passed')

