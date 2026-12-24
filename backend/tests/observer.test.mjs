import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {randomBytes,createHash} from 'node:crypto'
import {mkdtempSync,cpSync,rmSync,writeFileSync,renameSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'
import {DatabaseSync} from 'node:sqlite'

test('private website → OTel → SQLite → persistent MCP → authorized dashboard', {timeout:45000},async t=>{
 const cwd=mkdtempSync(join(tmpdir(),'ddops-local-'))
 const store='.verify-'+randomBytes(8).toString('hex'),dir=resolve('observer',store)
 const socket=createServer().listen(0,'127.0.0.1')
 await once(socket,'listening')
 const port=String(socket.address().port),origin='http://127.0.0.1:'+port
 socket.close()
 cpSync('drizzle',join(cwd,'drizzle'),{recursive:true})
 const tokens=['admin','viewer'].map(()=>randomBytes(32).toString('hex'))
 const entries=['admin','viewer'].map((role,i)=>({role,actor:role,scope:'local',tokenHash:createHash('sha256').update(tokens[i]).digest('hex')}))
 writeFileSync(join(cwd,'users.json'),JSON.stringify(entries))
 // Observe actual transport attempts, including failed ones. No requests are intercepted.
 writeFileSync(join(cwd,'network.cjs'),`let calls=0
 require('node:diagnostics_channel').subscribe('undici:request:create',({request})=>{
   if(new URL(request.origin).hostname.endsWith('.fedex.com'))calls++
 })
 // Windows terminates a killed process without running Node exit handlers.
 process.stdin.resume()
 process.stdin.once('end',()=>process.emit('SIGTERM'))
 process.on('exit',()=>console.info('Carrier transport attempts '+calls))`)
 const proc=spawn(process.execPath,['-r','./network.cjs','-r',resolve('scripts/preload.cjs'),resolve('scripts/server.mjs')],{
  cwd,env:{PATH:process.env.PATH,PORT:port,USERS_FILE:'users.json',FEDEX_SCOPE:'local',DDOPS_STORE:store},
  stdio:['pipe','pipe','pipe']})
 let log=''
 for(const stream of [proc.stdout,proc.stderr])stream.on('data',d=>log+=d)
 async function stop(){
  if(proc.exitCode!==null||proc.signalCode!==null)return
  const exit=once(proc,'close')
  proc.stdin.end()
  const timer=setTimeout(()=>proc.kill('SIGKILL'),5000)
  await exit;clearTimeout(timer)
 }
 t.after(async()=>{await stop();for(const p of [cwd,dir,dir+'-offline'])rmSync(p,{recursive:true,force:true,maxRetries:5})})
 // Cold Windows starts can exceed eight seconds while the local CPU model is busy.
 const startDeadline=Date.now()+30000
 while(Date.now()<startDeadline&&proc.exitCode===null&&!log.includes('listening'))await wait(100)
 assert.match(log,/listening/)
 const auth=i=>({Authorization:'Bearer '+tokens[i]})
 async function get(path,code=200,headers=auth(0),options={}){
  const res=await fetch(origin+path,{headers,signal:AbortSignal.timeout(10000),...options})
  assert.equal(res.status,code,path+' returned '+res.status)
  return res
 }
 const summary=async()=> (await get('/api/observer/summary')).json()
 const first=await summary()
 assert.equal(first.state,'No data')
 assert.deepEqual(first.traces,[])
 await get('/healthz')
 await wait(5400)
 const before=await summary()
 assert.equal(before.volume.total,1)
 const marker=randomBytes(16).toString('hex')
 const response=await get('/readyz?private='+marker,200,{...auth(0),'x-private':marker})
 const trace=response.headers.get('x-request-id')
 assert.match(trace,/^[0-9a-f]{32}$/)
 await wait(5400)
 const after=await summary()
 assert.equal(after.service,'ddops-website')
 assert.equal(after.volume.total,before.volume.total+1)
 assert.equal(after.errors.total,0)
 assert.equal(after.traces.length,2)
 const span=after.traces.find(x=>x.trace_id===trace)
 assert(span?.operation==='readyz'&&span.status===200&&span.ms>=0)
 const {rows}=await (await get('/api/observer/trace/'+trace)).json()
 const linked=rows.find(x=>x.signal==='log'&&x.span_id===span.span_id&&x.trace_id===trace)
 const database=rows.find(x=>x.operation==='sqlite.read'&&x.parent_id===span.span_id)
 assert(linked&&database)
 console.log(JSON.stringify({trace,observed:span.observed_at,http:span.id,log:linked.id,child:database.id,ms:span.ms,volume:[before.volume.total,after.volume.total]}))
 assert.equal(log.match(/"outcome":"connected"/g)?.length,1)
 await get('/api/observer/summary',401,{})
 await get('/api/observer/summary',403,auth(1))
 await get('/api/observer/summary?tool=recent_logs',403)
 await get('/api/observer/trace/invalid',403)
 await get('/api/observer/summary',403,{...auth(0),origin:'https://example.org'})
 const exchange=async i=>(await get('/api/session',204,{...auth(i),origin},{method:'POST'})).headers.get('set-cookie').split(';')[0]
 const admin=await exchange(0),viewer=await exchange(1)
 const post=(cookie,code,headers={},enabled=false)=>get('/api/ops/fedex',code,{cookie,origin,'X-DDOps':'console','content-type':'application/json',...headers},{method:'POST',body:JSON.stringify({enabled})})
 await post(viewer,403)
 await post(admin,403,{origin:'https://example.org'})
 await post(admin,403,{'X-DDOps':''})
 await post(admin,403,{'X-FedEx-Service':marker})
 await post('',403,auth(0))
 await post(admin,409,{},true)
 await post(admin,200)
 const settings=await (await get('/api/ops/settings')).json()
 assert(settings.log.some(x=>x.action==='FedEx integration'&&x.actor==='admin'&&x.subject==='Disabled'))
 const view=await (await get('/api/ops/overview')).json()
 assert.equal(view.fedex.state,'disabled')
 assert.deepEqual(view.parcels,[])
 assert.deepEqual(view.fedex.missing,[])
 const review=await (await get('/api/observer/investigate')).json()
 assert.equal(review.metrics.length,5)
 assert(review.findings.some(x=>x.logs.length&&x.missing.length))
 assert(!JSON.stringify(review).includes(marker))
 // Take the isolated store offline and verify that the website survives and reconnects.
 if(process.platform!=='win32'){
  renameSync(dir,dir+'-offline')
  mkdirSync(dir);mkdirSync(join(dir,'evidence.sqlite'))
  try{
   await get('/api/observer/summary',503)
   await get('/healthz')
  }finally{rmSync(dir,{force:true,recursive:true});renameSync(dir+'-offline',dir)}
  await wait(1800)
  assert.equal((await summary()).state,'Observed')
  assert.match(log,/"outcome":"disconnected"/)
 }
 let code
 for(let i=0;i<25&&code!==429;i++)code=(await fetch(origin+'/api/observer/summary',{headers:auth(0)})).status
 assert.equal(code,429)
 await stop()
 assert.match(log,/Carrier transport attempts 0/)
 assert.match(log,/"scheduler":"stopped","calls":0/)
 const db=new DatabaseSync(join(dir,'evidence.sqlite'),{readOnly:true})
 const all=JSON.stringify(db.prepare('SELECT * FROM events').all())
 db.close()
 for(const secret of [...tokens,marker,admin.split('=')[1],origin])assert(!(all+log).includes(secret))
 assert(!all.includes('fedex.oauth')&&!all.includes('fedex.track'))
 console.log('Verified empty, authentication, role, origin, CSRF, service denial, audit, correlation, redaction, read limits and zero FedEx transport attempts.')
 if(process.platform!=='win32')console.log('Verified real offline store, 503, server health and MCP recovery.')
})
