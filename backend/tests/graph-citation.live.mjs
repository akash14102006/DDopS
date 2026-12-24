// Read-only proof against the latest retained automatic findings. No incident creation.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
const g=JSON.parse(readFileSync('data/graph3d/snapshot.json'))
assert.equal(g.status,'connected')
assert.ok(Math.abs(Date.now()-g.readAt)<25000)
const db=new DatabaseSync('agents/.runtime/runs.db',{readOnly:true})
try{
 const recent=db.prepare("select id,output,state from runs where kind='auto' and output is not null order by created desc limit 14").all()
 let proof
 for(const run of recent){
  const o=JSON.parse(run.output),read=o.graph_read
  if(read?.status!=='read'||!o.findings?.length)continue
  const nodes=g.nodes.filter(n=>n.fields.run_id===run.id)
  const agent=nodes.find(n=>n.kind==='Agent'&&n.label==='Detector')
  if(!agent)continue
  assert.ok(read.calls.includes('find_signals')&&read.calls.includes('inspect_signal')&&read.calls.includes('evidence_path'))
  const cited=o.findings.find(x=>x.ref===read.ref)
  if(!cited)continue
  const finding=nodes.find(n=>n.kind==='Finding'&&n.label===cited.kind)
  assert.ok(g.edges.some(e=>e.rel==='FLAGGED'&&e.a===agent.id&&e.b===finding.id))
  const link=g.edges.find(e=>e.rel==='CITES'&&e.a===finding.id&&e.citation===read.graph_ref)
  assert.ok(link)
  const signal=g.nodes.find(n=>n.id===link.b)
  assert.equal(signal.ref,read.graph_ref)
  assert.equal(signal.fields.trace_id,cited.trace_id)
  proof={run:run.id,state:run.state,readAt:g.readAt,revision:g.revision,tools:read.calls,role:agent.label,
   finding:finding.label,cited:link.citation,signal:signal.label,trace:cited.trace_id,
   model:o.ai.status,judge:o.judge.status,assessment:o.report.ai_assessment}
  break
 }
 assert.ok(proof,'No eligible automatic finding in this bounded projection')
 console.log(proof)
 writeFileSync('data/graph3d/agent-verification.json',JSON.stringify(proof,null,2))
}finally{db.close()}
