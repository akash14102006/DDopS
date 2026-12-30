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
 const owner={scope:'local',actor:'member',role:'reviewer'}
 const ids=changes=>investigationHistory(db,{...owner,...changes}).map(row=>row.id)
 db.transaction(()=>{
  add('own','member',1)
  add('shared','system',2,'auto')
  add('review','other',3,'manual','awaiting_review')
  for(let i=0;i<305;i++)add('private'+i,'other',4+i)
 })
 assert.deepEqual(ids({role:'jury'}),[])
 assert.deepEqual(ids({role:'reviewer'}),['review','shared','own'])
 assert.deepEqual(ids({role:'admin',guest:true}),['own'])
 assert.equal(ids({role:'admin'}).length,300)
 assert.deepEqual(ids({role:'viewer'}),[])
 assert.deepEqual(ids({role:'admin',scope:'personal'}),[])
 db.prepare("INSERT INTO chat_library(actor,run,removed) VALUES('member','own',1)").bind().run()
 assert.deepEqual(ids(),['review','shared'])
})

import {spawn} from 'node:child_process'
import {once} from 'node:events'

test('Concurrent web processes migrate once and share session revocation after restart',{timeout:30000},async t=>{
 const dir=mkdtempSync(join(tmpdir(),'ddops-replicas-'))
 const file=join(dir,'store.db'),app=join(dir,'app')
 mkdirSync(app)
 const db=openDB(file)
 const id=db.prepare('SELECT id FROM bootstrap_store').bind().first().id
 const actor=randomUUID(),session=randomUUID()
 db.prepare("INSERT INTO accounts(id,scope,role,state,created,verified) VALUES(?,?,'viewer','active',?,?)").bind(actor,'org-'+actor,Date.now(),Date.now()).run()
 db.prepare("INSERT INTO account_sessions VALUES(?,?,?,?,1)").bind(session,actor,Date.now(),Date.now()+60000).run()
 db.prepare("DROP TABLE account_notifications").bind().run()
 db.prepare("DELETE FROM migrations WHERE name='0010_account_notifications.sql'").bind().run()
 db.close()
 const source=`
  import {hostedDatabase} from './scripts/sqlite.mjs'
  const [file,store,app,actor,session]=process.argv.slice(1)
  const db=hostedDatabase({DB_FILE:file,DDOPS_WEB_STORE_ID:store},app)
  process.on('message',op=>{
   if(op==='close'){db.close();process.disconnect();return}
   if(op==='revoke')db.transaction(()=>{
    db.prepare('DELETE FROM account_sessions WHERE actor=?').bind(actor).run()
    db.prepare('UPDATE accounts SET revision=revision+1 WHERE id=?').bind(actor).run()
   })
   process.send(db.prepare('SELECT revision,(SELECT COUNT(*) FROM account_sessions WHERE digest=?) AS sessions,(SELECT COUNT(*) FROM account_notifications) AS alerts FROM accounts WHERE id=?').bind(session,actor).first())
  })
  process.send('ready')
 `
 const children=new Set()
 t.after(async()=>{
  for(const proc of children)if(proc.exitCode===null&&proc.signalCode===null){
   const done=once(proc,'exit');proc.kill();await done
  }
  rmSync(dir,{recursive:true,force:true,maxRetries:5})
 })
 const launch=async()=>{
  const proc=spawn(process.execPath,['--input-type=module','-e',source,file,id,app,actor,session],
   {stdio:['ignore','ignore','inherit','ipc'],windowsHide:true})
  children.add(proc)
  assert.equal((await once(proc,'message'))[0],'ready')
  return proc
 }
 async function step(proc,op){
  const result=once(proc,op==='close'?'exit':'message')
  proc.send(op)
  return (await result)[0]
 }
 const [a,b]=await Promise.all([launch(),launch()])
 assert.deepEqual(await step(a,'read'),{revision:1,sessions:1,alerts:0})
 const revoked={revision:2,sessions:0,alerts:0}
 assert.deepEqual(await step(b,'revoke'),revoked)
 assert.deepEqual(await step(a,'read'),revoked)
 await Promise.all([step(a,'close'),step(b,'close')])
 const restarted=await launch()
 assert.deepEqual(await step(restarted,'read'),revoked)
 await step(restarted,'close')
})
