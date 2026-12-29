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
 const run=sync(),principal={role:'admin',scope:'local',account:true}
 await run({},{...principal,role:'viewer'})
 await run({},{...principal,scope:'org-test'})
 assert.equal(rows.size,0)
 await run({},principal)
 assert.equal(rows.size,1)
 await sync()({},principal)
 assert.equal(db.prepare('SELECT attempts FROM history_archive WHERE verified IS NOT NULL').bind().first().attempts,1)
})
