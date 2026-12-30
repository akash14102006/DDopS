import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {cloudHistory,partFilter} from '../scripts/cloud-history.mjs'

test('Both Catalyst readers select exactly one validated chunk prefix',()=>{
 const prefix='p1'+randomBytes(16).toString('hex')
 assert.equal(partFilter(prefix),"SnapshotKey LIKE '"+prefix+"*' LIMIT 41")
 for(const invalid of [prefix+'*','p1','',prefix.slice(1)])assert.throws(()=>partFilter(invalid))
})

function fixture(){
 const rows=new Map(),key=randomBytes(32),id=randomBytes(16).toString('hex')
 const row={id,created:new Date().toISOString(),kind:'auto',state:'awaiting_review'}
 const record={row,detail:{...row,output:{report:'confidential'}},history:[{run:id,seq:1,node:'reporter'}]}
 const store={
  async get(id){return rows.get(id)??null},
  async insert(items){for(const r of items){
   if(rows.has(r.SnapshotKey))throw Error('duplicate')
   rows.set(r.SnapshotKey,r.Payload)
  }},
  async parts(prefix){return new Map([...rows].filter(([k])=>k.startsWith(prefix)))},
  async keys(){return [...rows.keys()].filter(k=>k.startsWith('r1'))}
 }
 return {archive:cloudHistory(store,key,'a'),record,key,store,rows}
}

test('Concurrent captures publish one authenticated report and fail closed on tampering',async()=>{
 const {archive,record,key,store,rows}=fixture()
 const saved=await Promise.all([archive.save(record),archive.save(record)])
 assert.equal(saved.filter(r=>r.created).length,1)
 assert.equal(rows.size,1)
 assert.deepEqual(await archive.restore(),[record])
 const id=saved[0].id
 assert.ok(!rows.get(id).includes('confidential'))
 await assert.rejects(cloudHistory(store,key,'b').restore())
 await assert.rejects(cloudHistory(store,randomBytes(32),'a').restore())
 rows.set(id,rows.get(id).slice(1))
 await assert.rejects(archive.restore())
})

test('A missing part prevents restoration, including after an interrupted write',async()=>{
 const {archive,record,rows}=fixture()
 record.detail.output.report=randomBytes(20000).toString('hex')
 await archive.save(record)
 assert.ok(rows.size>2)
 assert.deepEqual(await archive.restore(),[record])
 rows.delete([...rows.keys()].find(k=>k.startsWith('p1')))
 await assert.rejects(archive.restore())
})

test('Wrong run and in-flight records never reach the cloud',async()=>{
 const {archive,record,rows}=fixture()
 record.history[0].run=randomBytes(16).toString('hex')
 await assert.rejects(archive.save(record))
 record.history[0].run=record.row.id
 record.detail.state=record.row.state='running'
 await assert.rejects(archive.save(record))
 assert.equal(rows.size,0)
})

import {openDB} from '../scripts/sqlite.mjs'
import {historySync} from '../scripts/history-sync.mjs'
test('A scoped worker sync records a verification receipt and never runs for a viewer',async t=>{
 const db=openDB()
 t.after(()=>db.close())
 const {archive,record,rows}=fixture()
 const id=record.row.id
 db.prepare("INSERT INTO ai_runs(id,actor,request_key,question,created,version,state) VALUES(?,'system',?,'',1,1,'awaiting_review')").bind(id,id).run()
 const sync=()=>historySync(db,()=>archive,{detail:async()=>record.detail,history:async()=>record.history})
 const run=sync(),principal={actor:'admin',role:'admin',scope:'local',account:true}
 await run({},{...principal,role:'viewer'},null,()=>true)
 await run({},{...principal,scope:'org-test'},null,()=>true)
 assert.equal(rows.size,0)
 await run({},principal,null,()=>true)
 assert.equal(rows.size,3)
 await sync()({},principal,null,()=>true)
 assert.equal(db.prepare('SELECT attempts FROM history_archive WHERE verified IS NOT NULL').bind().first().attempts,1)
})

import {archivedReport} from '../scripts/history-sync.mjs'
test('Recovered evidence survives a cold reader and never carries an approval grant',async t=>{
 const db=openDB()
 t.after(()=>db.close())
 const {archive,record,key,store}=fixture()
 const id=record.row.id,owner={actor:'owner',account:true,role:'reviewer',scope:'local'}
 db.prepare("INSERT INTO ai_runs(id,actor,request_key,question,created,version,state) VALUES(?,?,?,'',1,1,'awaiting_review')").bind(id,owner.actor,id).run()
 const worker={detail:async()=>record.detail,history:async()=>record.history}
 await historySync(db,()=>archive,worker)({},owner,id,()=>true)
 let accesses=0
 const read=archivedReport(db,()=>{accesses++;return cloudHistory(store,key,'a')})
 for(const edit of [{role:'jury'},{role:'viewer'},{account:false},{actor:'another'},{scope:'org-other'}])
  assert.equal(await read({},{...owner,...edit},id,()=>true),null)
 assert.equal(accesses,0)
 const copy=await read({},owner,id,()=>true)
 assert.equal(copy.state,'archived')
 assert.deepEqual(copy.output,record.detail.output)
 assert.equal(copy.digest,undefined)
 db.prepare('DELETE FROM history_archive WHERE run=?').bind(id).run()
 assert.deepEqual(await read({},owner,id,()=>true),copy)
 let valid=true
 assert.equal(await read({},owner,id,()=>{const before=valid;valid=false;return before}),null)
 db.prepare("INSERT INTO chat_library(actor,run,removed) VALUES(?,?,1)").bind(owner.actor,id).run()
 assert.equal(await read({},owner,id,()=>true),null)
})

test('Independent publishers agree and reject ambiguous or misdirected pointers',async()=>{
 const {archive,record,store,key,rows}=fixture()
 const other=cloudHistory(store,key,'a')
 await Promise.all([archive.publish(record),other.publish(record)])
 assert.equal(rows.size,3)
 const {row}=record
 assert.deepEqual(await other.find(row.id,row.state),record)
 const different=structuredClone(record)
 different.detail.output.report='different version'
 await assert.rejects(other.publish(different))
 assert.deepEqual(await archive.find(row.id,row.state),record)
 const another=fixture().record
 const {id}=await archive.save(another)
 rows.set([...rows.keys()].find(k=>k.startsWith('i1')),id)
 await assert.rejects(archive.find(row.id,row.state))
})

import {inspectCoverage} from '../scripts/catalyst-history.mjs'
test('Coverage distinguishes missing worker rows from missing backups without leaking report contents',async()=>{
 const {record,archive,rows}=fixture()
 record.row.created=record.detail.created='2026-12-29T20:32:12Z'
 await archive.publish(record)
 const result=await inspectCoverage(archive,[record],[])
 assert.equal(result.missingFromWindow,1)
 assert.equal(result.matched,1)
 assert.equal(result.knownOriginal,false)
 assert.equal(result.beforeFirstLoss,0)
 assert.equal(JSON.stringify(result).includes(record.row.id),false)
 assert.equal(JSON.stringify(result).includes(record.detail.output.report),false)
 const extra={...record.row,id:randomBytes(16).toString('hex')}
 const changed=await inspectCoverage(archive,[record],[record.row,extra])
 assert.equal(changed.pendingCapture,1)
 assert.equal(changed.missingFromWindow,0)
 await assert.rejects(inspectCoverage(archive,[{...record,history:[]}],[]))
 rows.clear()
 await assert.rejects(inspectCoverage(archive,[record],[]))
})

test('Competing versions cannot leave duplicate report rows behind a single cloud pointer',async()=>{
 const {archive,key,store,record}=fixture()
 const second=cloudHistory(store,key,'a')
 const changed=structuredClone(record)
 changed.detail.output.report='other report'
 const results=await Promise.allSettled([archive.publish(record),second.publish(changed)])
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
 const saved=await archive.find(record.row.id,record.row.state)
 assert.equal((await store.keys()).length,1)
 assert.deepEqual(await second.restore(),[saved])
 await assert.rejects(archive.publish(saved.detail.output.report==='other report'?record:changed))
 assert.equal((await store.keys()).length,1)
})

test('An interruption before writing evidence can be retried only by the same report',async()=>{
 const {archive,key,store,record}=fixture()
 const blocked=cloudHistory({...store,insert:async rows=>{
  if(rows.some(row=>row.SnapshotKey.startsWith('r1')))throw Error('write interrupted')
  return store.insert(rows)
 }},key,'a')
 await assert.rejects(blocked.publish(record))
 assert.equal(await archive.find(record.row.id,record.row.state),null)
 const changed=structuredClone(record)
 changed.detail.output.report='changed while offline'
 await assert.rejects(archive.publish(changed))
 await archive.publish(record)
 assert.deepEqual(await archive.restore(),[record])
})

test('Existing indexed evidence can be verified without adding claims or rewriting rows',async()=>{
 const {archive,record,rows,store,key}=fixture()
 await archive.publish(record)
 for(const k of rows.keys())if(k.startsWith('v1'))rows.delete(k)
 const original=[...rows]
 let attempts=0
 const reader=cloudHistory({...store,async insert(){attempts++;throw Error('unexpected write')}},key,'a')
 const result=await reader.publish(record)
 assert.equal(result.indexed,false)
 assert.equal(result.created,false)
 assert.equal(attempts,0)
 assert.deepEqual([...rows],original)
})

test('A late writer cannot stamp a newer lease or publish hidden or revoked history',async t=>{
 const db=openDB()
 t.after(()=>db.close())
 const {record,archive,rows}=fixture()
 const {id}=record.row
 const owner={actor:'owner',scope:'local',role:'reviewer',account:true}
 const sql=(q,...args)=>db.prepare(q).bind(...args)
 sql("INSERT INTO ai_runs(id,actor,request_key,question,created,version,state) VALUES(?,?,?,'',1,1,'awaiting_review')",id,owner.actor,id).run()
 const expire=()=>sql('UPDATE history_archive SET due=0 WHERE run=?',id).run()
 const receipt=()=>sql('SELECT attempts,receipt FROM history_archive WHERE run=?',id).first()
 const run=(principal,active,hook)=>historySync(db,()=>archive,{
  detail:async()=>record.detail,
  history:async()=>{hook?.();return record.history}
 })({},principal,id,active)
 await run({...owner,actor:'other'},()=>true)
 assert.equal(receipt(),undefined)
 let valid=true
 await run(owner,()=>valid,()=>{valid=false})
 assert.equal(rows.size,0)
 expire()
 await run(owner,()=>true,()=>sql('INSERT INTO chat_library(actor,run,removed) VALUES(?,?,1)',owner.actor,id).run())
 assert.equal(rows.size,0)
 sql('UPDATE chat_library SET removed=0 WHERE run=?',id).run()
 expire()
 await run(owner,()=>true,()=>sql('UPDATE history_archive SET attempts=attempts+1 WHERE run=?',id).run())
 assert.equal(receipt().receipt,null)
 assert.equal(rows.size,0)
 expire()
 await run(owner,()=>true)
 assert.ok(receipt().receipt)
})

test('A late cloud acknowledgement cannot replace a receipt owned by the next attempt',async t=>{
 const db=openDB()
 t.after(()=>db.close())
 const {record,archive}=fixture()
 const {id}=record.row
 const sql=(q,...args)=>db.prepare(q).bind(...args)
 sql("INSERT INTO ai_runs(id,actor,request_key,question,created,version,state) VALUES(?,'system',?,'',1,1,'awaiting_review')",id,id).run()
 const next=randomBytes(32).toString('hex')
 const delayed={async publish(value){
  const result=await archive.publish(value)
  sql('UPDATE history_archive SET attempts=attempts+1,receipt=?,verified=? WHERE run=?',next,Date.now(),id).run()
  return result
 }}
 const sync=historySync(db,()=>delayed,{detail:async()=>record.detail,history:async()=>record.history})
 await sync({},{actor:'member',role:'reviewer',scope:'local',account:true},id,()=>true)
 assert.equal(sql('SELECT receipt FROM history_archive WHERE run=?',id).first().receipt,next)
})

test('A cold sync recovers a lost acknowledgement after the worker loses the run',async t=>{
 const db=openDB()
 t.after(()=>db.close())
 const {record,archive,store,key,rows}=fixture()
 const {id}=record.row
 const owner={actor:'owner',scope:'local',role:'reviewer',account:true}
 const sql=(q,...args)=>db.prepare(q).bind(...args)
 sql("INSERT INTO ai_runs(id,actor,request_key,question,created,version,state) VALUES(?,?,?,'',1,1,'awaiting_review')",id,owner.actor,id).run()
 const worker={detail:async()=>record.detail,history:async()=>record.history}
 const lost={async publish(value){await archive.publish(value);throw Error('Acknowledgement lost')}}
 await historySync(db,()=>lost,worker)({},owner,id,()=>true)
 const receipt=()=>sql('SELECT receipt,verified FROM history_archive WHERE run=?',id).first()
 assert.equal(receipt().verified,null)
 const before=[...rows],expected=before.find(([k])=>k.startsWith('r1'))[0]
 let reads=0,valid=true,writes=0
 const cold=cloudHistory({...store,
  async insert(){writes++;throw Error('Unexpected write')},
  async get(k){reads++;return store.get(k)}
 },key,'a')
 const retry=async(status,active=()=>true)=>{
  sql('UPDATE history_archive SET due=0 WHERE run=?',id).run()
  const gone=async()=>{throw Object.assign(Error('Worker error'),{status})}
  const source=status===200?{detail:worker.detail,history:async()=>[]}: {detail:gone}
  await historySync(db,()=>cold,source)({},owner,id,active)
 }
 await retry(403)
 assert.equal(reads,0)
 assert.equal(receipt().verified,null)
 await retry(404,()=>{if(reads)valid=false;return valid})
 assert.equal(receipt().verified,null)
 await retry(200)
 assert.equal(receipt().receipt,expected)
 sql('UPDATE history_archive SET receipt=NULL,verified=NULL WHERE run=?',id).run()
 await retry(404)
 assert.equal(receipt().receipt,expected)
 assert.ok(receipt().verified)
 assert.equal(writes,0)
 assert.deepEqual([...rows],before)
 const read=archivedReport(db,()=>cold)
 assert.equal((await read({},owner,id,()=>true)).state,'archived')
 assert.equal(await read({},{...owner,role:'viewer'},id,()=>true),null)
})

test('An empty event response cannot reserve an incomplete version',async()=>{
 const {archive,record,rows}=fixture()
 record.row.state=record.detail.state='complete'
 await assert.rejects(archive.publish({...record,history:[]}))
 assert.equal(rows.size,0)
 await archive.publish(record)
 assert.deepEqual(await archive.find(record.row.id,'complete'),record)
})

test('A recycled worker can finish indexing fully stored evidence only while authorized',async t=>{
 const db=openDB()
 t.after(()=>db.close())
 const {record,store,rows,archive,key}=fixture()
 const {id,state}=record.row
 const sql=(q,...args)=>db.prepare(q).bind(...args)
 sql("INSERT INTO ai_runs(id,actor,request_key,question,created,version,state) VALUES(?,'system',?,'',1,1,?)",id,id,state).run()
 const interrupted=cloudHistory({...store,async insert(batch){
  if(batch.some(row=>row.SnapshotKey.startsWith('i1')))throw Error('Index unavailable')
  return store.insert(batch)
 }},key,'a')
 await assert.rejects(interrupted.publish(record))
 const stored=[...rows]
 assert.equal(stored.length,2)
 assert.equal(await archive.find(id,state),null)
 assert.equal(await archive.reconcile(id,state,()=>false),null)
 const wrong=cloudHistory({...store,async get(k){
  return k.startsWith('v1')?stored.find(([name])=>name.startsWith('r1'))[0]:store.get(k)
 }},key,'a')
 await assert.rejects(wrong.reconcile(randomBytes(16).toString('hex'),state,()=>true))
 assert.deepEqual([...rows],stored)
 const principal={actor:'member',account:true,role:'reviewer',scope:'local'}
 const gone={async detail(){throw Object.assign(Error('Run missing'),{status:404})}}
 const sync=async(active)=>{
  sql('UPDATE history_archive SET due=0 WHERE run=?',id).run()
  await historySync(db,()=>archive,gone)({},principal,id,active)
 }
 await sync(()=>true)
 assert.deepEqual(await archive.find(id,state),record)
 assert.equal(rows.size,3)
 for(const [k,value] of stored)assert.equal(rows.get(k),value)
 assert.equal(sql('SELECT receipt FROM history_archive WHERE run=?',id).first().receipt,
  stored.find(([k])=>k.startsWith('r1'))[0])
})
