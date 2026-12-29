import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {hostedDatabase,openDB} from '../scripts/sqlite.mjs'
import {investigationHistory} from '../scripts/bridge.mjs'

test('A replacement deployment reopens the designated store and rejects missing, local and wrong stores',t=>{
 const dir=mkdtempSync(join(tmpdir(),'ddops-cold-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const app=join(dir,'app'),file=join(dir,'primary.db'),backup=join(dir,'snapshot.db')
 mkdirSync(app)
 const db=openDB(file)
 const id=db.prepare('SELECT id FROM bootstrap_store').bind().first().id
 db.prepare("INSERT INTO ai_runs(id,actor,request_key,question,created,version,state) VALUES(?,?,?,'',1,1,'awaiting_review')").bind(randomUUID(),'operator',randomUUID()).run()
 db.backup(backup)
 db.close()
 const env={DB_FILE:backup,DDOPS_WEB_STORE_ID:id}
 assert.throws(()=>hostedDatabase({},app))
 assert.throws(()=>hostedDatabase(env,dir))
 assert.throws(()=>hostedDatabase({...env,DDOPS_WEB_STORE_ID:'f'.repeat(32)},app))
 const missing=join(dir,'missing.db')
 assert.throws(()=>hostedDatabase({...env,DB_FILE:missing},app))
 assert.equal(existsSync(missing),false)
 for(let i=0;i<2;i++){
  const restored=hostedDatabase(env,app)
  try{
   assert.equal(restored.prepare('SELECT state FROM ai_runs').bind().first().state,'awaiting_review')
   assert.equal(restored.prepare('SELECT count(*) n FROM admin_bootstrap').bind().first().n,0)
  }finally{restored.close()}
 }
})

test('Other actors cannot displace permitted investigations before pagination',t=>{
 const db=openDB()
 t.after(()=>db.close())
 const add=(id,actor,created,kind='manual',state='complete')=>db.prepare(
  "INSERT INTO ai_runs(id,actor,request_key,question,created,version,kind,state) VALUES(?,?,?,'',?,1,?,?)"
 ).bind(id,actor,id,created,kind,state).run()
 const owner={scope:'local',actor:'member',role:'jury'}
 const ids=changes=>investigationHistory(db,{...owner,...changes}).map(row=>row.id)
 db.transaction(()=>{
  add('own','member',1)
  add('shared','system',2,'auto')
  add('review','other',3,'manual','awaiting_review')
  for(let i=0;i<305;i++)add('private'+i,'other',4+i)
 })
 assert.deepEqual(ids(),['shared','own'])
 assert.deepEqual(ids({role:'reviewer'}),['review','shared','own'])
 assert.deepEqual(ids({role:'admin',guest:true}),['own'])
 assert.equal(ids({role:'admin'}).length,300)
 assert.deepEqual(ids({role:'viewer'}),[])
 assert.deepEqual(ids({role:'admin',scope:'personal'}),[])
 db.prepare("INSERT INTO chat_library(actor,run,removed) VALUES('member','own',1)").bind().run()
 assert.deepEqual(ids(),['shared'])
})
