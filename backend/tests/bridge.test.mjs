import {test} from 'node:test'
import assert from 'node:assert/strict'
import {openDB} from '../scripts/sqlite.mjs'
import {createBridge,defaultModel} from '../scripts/bridge.mjs'

test('Unattended runs only use installed local models or explicitly enabled Groq',()=>{
 const options={automatic:true,configured:true,embedded:false}
 assert.equal(defaultModel(options),'evidence')
 assert.equal(defaultModel({...options,embedded:true}),'embedded-qwen')
 assert.equal(defaultModel({...options,autoGroq:true}),'groq/openai/gpt-oss-20b')
 for(const overrides of [{hosted:true},{configured:false},{automatic:false}]){
  assert.equal(defaultModel({...options,autoGroq:true,...overrides}),'evidence')
 }
})

// No watchers, network, real tokens, instrumentation or live store.
function setup(t) {
 const db=openDB()
 t.after(()=>db.close())
 const id='a'.repeat(32)
 const payload={data:{sources:{minutes:15,facts:{}}},reconciliation:[]}
 db.prepare('INSERT INTO ai_runs VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id,'operator','request1','Review?',Date.now(),null,1,'manual','awaiting_review',JSON.stringify(payload),'input').run()
 let fault=true, received=0
 const r={state:'awaiting_review',output:{report:{observed:1}}}
 const client={
  detail:async()=>structuredClone(r),history:async()=>[],
  async review(_,principal,choice,reason){
   if(fault)throw Error('offline')
   received++
   r.state=choice
   r.output.review={reviewer:principal.id,reason,choice,executed:false}
  }}
 let b=createBridge(db,'isolated',client)
 function call(action='',body,changes={}){
  return b.route({method:body?'POST':'GET',path:'/api/ops/investigations/'+id+action,actor:'operator',role:'reviewer',scope:'local',
    env:{INTERACTIVE:true,PRIVATE_READER:true},request:new Request('http://localhost'),url:new URL('http://localhost'),...changes},body)
 }
 return {db,r,call,id,recover(){fault=false;b=createBridge(db,'isolated',client);return b.syncReview(id)},received:()=>received}
}
test('Private investigation guards reject wrong scope, role, origin, service and replay cursor',async t=>{
 const {call}=setup(t)
 for(const context of [{role:'viewer'},{scope:'other'},{env:{PRIVATE_READER:false}},{request:new Request('http://localhost',{headers:{'X-FedEx-Service':'1'}})}])
  assert.equal((await call('',null,context)).status,403)
 assert.equal((await call('/review',{}, {env:{PRIVATE_READER:true,INTERACTIVE:false}})).status,403)
 assert.equal((await call('/events',null,{request:new Request('http://localhost',{headers:{'last-event-id':'-1'}})})).status,422)
 assert.equal((await call('/review',{reason:'password = private',choice:'approve'})).status,422)
})
test('Decision binds to report version and survives lost connection and restart exactly once',async t=>{
 const {call,r,recover,received,db}=setup(t)
 const {digest}=await (await call()).json()
 const body={version:1,digest,reason:'Confirmed in isolated test',choice:'approve'}
 assert.equal((await call('/review',{...body,version:0})).status,409)
 r.output.report.observed++
 assert.equal((await call('/review',body)).status,409)
 body.digest=(await (await call()).json()).digest
 assert.equal((await call('/review',body)).status,202)
 assert.equal((await call('/review',body)).status,409)
 assert.equal((await call('/cancel',{})).status,409)
 assert.equal(received(),0)
 await recover()
 await recover()
 await recover()
 assert.equal(received(),1)
 const saved=(await (await call()).json()).review
 assert.equal(saved.actor,'operator')
 assert.ok(saved.acknowledged)
 assert.equal(db.prepare('SELECT count(*) n FROM ai_votes').bind().first().n,1)
 assert.equal(db.prepare("SELECT count(*) n FROM ops WHERE kind='task'").bind().first().n,0)
})
test('Attempt projection is idempotent, groups distinct retries and preserves separate decisions',t=>{
 const db=openDB()
 t.after(()=>db.close())
 const bridge=createBridge(db,'isolated',{})
 for(const id of ['a','b']){
  const record={id,operation:'api.me',category:'client',trace:id.repeat(32),state:'Pending',sql:[],at:Date.now(),
   spans:[{operation:'api.me',observed_at:'2026-01-01T00:00:00Z',status:401}]}
  db.prepare('INSERT INTO ops(tenant,kind,id,body,changed) VALUES(?,?,?,?,?)').bind('local:fedex','diagnostic',id,JSON.stringify(record),Date.now()).run()
 }
 for(let i=0;i<3;i++){
  const p=bridge.projection()
  assert.equal(p.open,1)
  assert.equal(p.cases[0].count,2)
  assert.equal(p.pending,2)
  assert.equal(p.collector,0)
 }
})

test('Chat controls enforce owner, lock, pending review and audit retention',async t=>{
 const {call,id,db}=setup(t)
 const op=(op,value)=>call('/library',{op,value})
 assert.equal((await call('/library',{op:'pin'},{actor:'other',role:'admin'})).status,403)
 assert.equal((await op('rename','<invalid>')).status,422)
 assert.equal((await op('rename','Service requests')).status,200)
 assert.equal((await op('lock')).status,200)
 assert.equal((await op('archive')).status,409)
 assert.equal((await op('unlock')).status,200)
 assert.equal((await op('delete')).status,409)
 db.prepare("UPDATE ai_runs SET state='approved' WHERE id=?").bind(id).run()
 assert.equal((await op('delete')).status,200)
 assert.equal((await call()).status,404)
 assert.equal((await call('',null,{actor:'other',role:'admin'})).status,200)
 assert.equal(db.prepare('SELECT count(*) n FROM ai_runs WHERE id=?').bind(id).first().n,1)
})

