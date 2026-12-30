import test from 'node:test'
import assert from 'node:assert/strict'
import {createBridge} from '../scripts/bridge.mjs'
import {openDB} from '../scripts/sqlite.mjs'
import {juryLimit} from '../scripts/extensions.mjs'

function setup(t,role='reviewer'){
 const db=openDB(),jobs=[],reads=[]
 t.after(()=>db.close())
 const bridge=createBridge(db,'aaaaaaaa',{
  health:async()=>({groq:{configured:true,private:'internal'}}),
  host:async job=>jobs.push(job)
 })
 bridge.registerReader(async(tool,args)=>{reads.push([tool,args]);return []})
 const call=(input,endpoint='investigations')=>bridge.route({
  actor:'guest-a',guest:true,role,method:input?'POST':'GET',scope:'local',env:{INTERACTIVE:true,PRIVATE_READER:true},
  request:new Request('http://localhost'),url:new URL('http://localhost'),path:'/api/ops/'+endpoint
 },input)
 return {db,jobs,reads,call}
}
const data={key:'review-key',model:'groq/openai/gpt-oss-20b',question:'Check status',
 skill:'---\nname: Latency\n---\nCompare durations.',plugin:{name:'HTTP',tools:['recent_traces']}}
test('Jury cannot read raw sources or start work through the bridge',async t=>{
 const {call,jobs,reads}=setup(t,'jury')
 for(const endpoint of ['sources','investigations','llm','incidents','journeys']){
  assert.equal((await call(null,endpoint)).status,403)
  assert.equal((await call(data,endpoint)).status,403)
 }
 assert.equal(jobs.length+reads.length,0)
})
test('Restricted reviewer sees model availability and forwards a skill once',async t=>{
 const {call,jobs,reads}=setup(t)
 assert.deepEqual((await (await call(null,'sources')).json()).companion,{groq:{configured:true}})
 assert.equal((await call(data)).status,202)
 assert.equal((await call(data)).status,202)
 assert.equal(jobs.length,1)
 assert.equal(jobs[0].question,'Check status\nReview focus: Compare durations.')
 assert.deepEqual(reads,[['recent_traces',{service:'ddops-website',run:'aaaaaaaa',minutes:15,limit:8}]])
 assert.deepEqual(jobs[0].sources.extensions,{skill:'Latency',plugin:'HTTP',tools:{recent_traces:0}})
 assert.equal((await call({...data,skill:'# Timing\nCheck latency'})).status,409)
})
test('Unsafe extensions are rejected before reading MCP or starting a job',async t=>{
 const {call,reads,jobs}=setup(t)
 for(const change of [{skill:'# Test\npassword=abc'},{model:'evidence'},{plugin:{...data.plugin,url:'https://example.invalid'}},{plugin:{name:'Execute',tools:['shell']}}]){
  assert.equal((await call({...data,...change})).status,422)
 }
 assert.equal(reads.length+jobs.length,0)
})
test('Rolling jury limits expire independently and leave evidence mode available',t=>{
 const {db}=setup(t)
 const one=(sql,...args)=>db.prepare(sql).bind(...args).first()
 const now=Date.now(),hour=3600000
 for(let i=0;i<36;i++){
  db.prepare('INSERT INTO ai_runs VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(String(i),'guest-'+Math.floor(i/8),'key'+i,'Review',now-i*90000,null,1,'manual','complete',JSON.stringify({data:{sources:{model:data.model}}}),'hash').run()
  if(i===7)assert.match(juryLimit(one,'guest-0',data.model,now),/Five-hour/)
 }
 assert.match(juryLimit(one,'guest-new',data.model,now),/Five-hour/)
 assert.match(juryLimit(one,'guest-new',data.model,now+6*hour),/Daily/)
 assert.equal(juryLimit(one,'guest-new','evidence',now),undefined)
 assert.equal(juryLimit(one,'guest-new',data.model,now+25*hour),undefined)
})
