import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {mkdtempSync,cpSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as wait} from 'node:timers/promises'

test('isolated readiness failure → SQLite evidence → LangGraph → one advisory decision without task creation',{timeout:60000},async t=>{
 const cwd=mkdtempSync(join(tmpdir(),'ddops-review-'))
 const store='.verify-'+randomBytes(8).toString('hex')
 cpSync('drizzle',join(cwd,'drizzle'),{recursive:true})
 const listener=createServer().listen(0,'127.0.0.1')
 await once(listener,'listening')
 const port=listener.address().port,origin='http://127.0.0.1:'+port
 listener.close()
 writeFileSync(join(cwd,'stop.cjs'),"process.stdin.resume();process.stdin.once('end',()=>process.emit('SIGTERM'))")
 const token=randomBytes(32).toString('hex')
 writeFileSync(join(cwd,'users.json'),JSON.stringify([{actor:'local-admin',scope:'local',role:'admin',tokenHash:createHash('sha256').update(token).digest('hex')}]))
 const child=spawn(process.execPath,['-r','./stop.cjs','-r',resolve('scripts/preload.cjs'),resolve('scripts/server.mjs')],{cwd,env:{PATH:process.env.PATH,PORT:String(port),DDOPS_STORE:store,USERS_FILE:'users.json',FEDEX_ENABLED:'false'}})
 let log='',db
 child.stdout.on('data',d=>log+=d)
 child.stderr.on('data',d=>log+=d)
 t.after(async()=>{
  db?.close()
  if(child.exitCode===null){
   const done=once(child,'close')
   child.stdin.end()
   const fallback=setTimeout(()=>child.kill(),5000)
   await done;clearTimeout(fallback)
  }
  for(const path of [cwd,resolve('observer',store)])rmSync(path,{recursive:true,force:true,maxRetries:5})
 })
 const startDeadline=Date.now()+30000
 while(Date.now()<startDeadline&&child.exitCode===null&&!log.includes('listening'))await wait(100)
 assert.match(log,/listening/)

 const login=await fetch(origin+'/api/session',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token}})
 assert.equal(login.status,204)
 const Cookie=login.headers.get('set-cookie').split(';')[0]
 db=new DatabaseSync(join(cwd,'data/ddops.db'))
 // Exercise a real missing-schema error only in this disposable copy.
 db.exec('ALTER TABLE cases RENAME TO unavailable_cases')
 const failure=await fetch(origin+'/readyz')
 db.exec('ALTER TABLE unavailable_cases RENAME TO cases')
 assert.equal(failure.status,500)
 assert.equal((await fetch(origin+'/readyz')).status,200)
 assert.equal((await fetch(origin+'/api/me')).status,401)
 const trace=failure.headers.get('x-request-id')
 const get=async()=> (await (await fetch(origin+'/api/observer/summary',{headers:{Cookie}})).json()).agents
 let a
 for(let i=0;i<16;i++){
  await wait(2000);a=await get()
  if(a?.incidents.length>=2)break
 }
 const r=a.incidents.find(x=>x.trace===trace)
 assert(r,log.slice(-500))
 assert.equal(r.neural,true)
 assert.equal(r.category,'database')
 assert.equal(r.sql[0].code,1)
 assert.equal(r.matched,2)
 assert(!JSON.stringify(r).includes('unavailable_cases'))
 assert(r.files.some(x=>x.startsWith('scripts/sqlite.mjs:')))
 const alarm=a.incidents.find(x=>x.verdict==='Possible false alarm')
 assert(alarm)
 const decide=async(id,state,headers={Cookie,Origin:origin})=>(await fetch(origin+'/api/observer/decision',{method:'POST',headers:{...headers,'X-DDops':'console','Content-Type':'application/json'},body:JSON.stringify({id,state})})).status
 const tasks=()=>db.prepare("SELECT COUNT(*) n FROM ops WHERE kind='task'").get().n
 assert.equal(tasks(),0)
 assert.equal(await decide(r.id,'Approved',{Authorization:'Bearer '+token,Origin:origin}),403)
 assert.equal(await decide(r.id,'Approved',{Cookie,Origin:'https://invalid.example'}),403)
 assert.equal(await decide(alarm.id,'False alarm'),200)
 assert.equal(tasks(),0)
 assert.deepEqual((await Promise.all([decide(r.id,'Approved'),decide(r.id,'Approved')])).sort(),[200,409])
 assert.equal(tasks(),0)
 assert.equal((await get()).incidents.find(x=>x.id===r.id).state,'Approved')
 assert.equal(db.prepare("SELECT COUNT(*) n FROM ledger WHERE action LIKE 'Investigation %'").get().n,2)
})
