// Manual staging only. Neither service inherits the other's credentials.
import {SMTPServer} from 'smtp-server'
import selfsigned from 'selfsigned'
import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {mkdtempSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'
import {policies} from '../scripts/policies.mjs'
import {createRequire} from 'node:module'
import {openPostgres} from '../scripts/postgres.mjs'

const check=(ok,step)=>{if(!ok)throw new Error(step)}
const rand=()=>randomBytes(24).toString('hex')
const endpoint='ep-quiet-bonus-bs0jiumr.c-7.ap-southeast-1.aws.neon.tech'
const root=mkdtempSync(join(tmpdir(),'ddops-rehearsal-'))
const base={PATH:process.env.PATH,DDOPS_STORAGE:'postgres',FEDEX_ENABLED:'false',DDOPS_NO_LOCAL_KEYS:'1'}
const local=process.platform==='win32'&&process.argv[2]==='--local-development'&&!process.env.CI
if(local)Object.assign(base,{SystemRoot:process.env.SystemRoot,TEMP:root,TMP:root,LOCALAPPDATA:root})
const processes=new Set()
let stage='scope',mail
function pass(label){
 console.log('PASS '+label)
 if(process.env.GITHUB_STEP_SUMMARY)
  writeFileSync(process.env.GITHUB_STEP_SUMMARY,'* '+label+'\n',{flag:'a'})
}
async function until(fn,attempts=90){
 for(let n=0;n<attempts;n++){
  const result=await fn()
  if(result)return result
  await wait(500)
 }
 throw Error('Deadline')
}
function start(exe,args,env){
 const proc=spawn(exe,args,{env,cwd:root,stdio:'ignore'})
 processes.add(proc)
 return proc
}
async function stop(proc){
 if(proc.exitCode===null&&proc.signalCode===null){
  const done=once(proc,'exit')
  proc.kill('SIGTERM')
  const timer=setTimeout(()=>proc.kill('SIGKILL'),8000)
  try{await done}finally{clearTimeout(timer)}
 }
 processes.delete(proc)
}
async function main(){
 if(!local)check(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY==='akash14102006/DDopS'&&
  process.env.GITHUB_REF==='refs/heads/main'&&process.env.GITHUB_EVENT_NAME==='workflow_dispatch','scope')
 const cfg=JSON.parse(local?readFileSync(0,'utf8').trim():process.env.REHEARSAL_PROFILE)
 delete process.env.REHEARSAL_PROFILE
 const groq=local&&cfg.inference?(await import('../scripts/local-providers.mjs')).localProviders().GROQ_API_KEY:process.env.REHEARSAL_GROQ
 delete process.env.REHEARSAL_GROQ
 const inference=cfg.inference===true
 check(inference===Boolean(groq),'provider scope')
 if(inference)check((local||process.env.GITHUB_RUN_ATTEMPT==='1')&&/^gsk_[a-zA-Z0-9_-]{32,100}$/.test(groq),'provider scope')
 check(cfg.project==='gentle-dream-86297940'&&(local||cfg.revision===process.env.GITHUB_SHA),'target')
 function role(name){
  const p='DDOPS_'+name.toUpperCase()
  check(/^[a-f0-9]{60}$/.test(cfg[name])&&/^[a-f0-9]{32}$/.test(cfg[name+'_pin']),'profile')
  return {...base,[p+'_STORE_ID']:cfg[name+'_pin'],[p+'_POSTGRES']:
   'postgresql://ddops_'+name+'_app:'+cfg[name]+'@'+endpoint+'/neondb'}
 }
 stage='development guard'
 const web=role('web'),worker=role('worker')
 const db=openPostgres(web)
 try{
  const existing=db.prepare("SELECT count(*) AS n FROM accounts WHERE email IS NULL OR email NOT LIKE 'rehearsal-%@example.invalid'").bind().first()
  check(existing.n===0,'non-rehearsal account')
 }finally{db.close()}
 stage='private TLS mail receiver'
 const pair=await selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,
  extensions:[{name:'subjectAltName',altNames:[{type:2,value:'localhost'},{type:7,ip:'127.0.0.1'}]}]})
 const auth=rand(),email='rehearsal-'+rand().slice(0,24)+'@example.invalid',inbox=[]
 writeFileSync(join(root,'root.pem'),pair.cert)
 mail=new SMTPServer({secure:true,key:pair.private,cert:pair.cert,disabledCommands:['STARTTLS'],
  onAuth(a,s,cb){cb(a.password===auth?null:Error(),{user:a.username})},
  onRcptTo(a,s,cb){cb(a.address===email?null:Error())},
  onData(stream,s,cb){let body='';stream.on('data',d=>body+=d);stream.on('end',()=>{
   inbox.push(body.replace(/=\r?\n/g,'').replaceAll('=3D','='));cb()
  })}})
 await new Promise(ok=>mail.listen(18465,'127.0.0.1',ok))
 const store='.verify-'+rand().slice(0,16)
 const mfa=randomBytes(32).toString('base64')
 const website=async port=>{
  const proc=start(process.execPath,['--require',resolve('scripts/preload.cjs'),resolve('scripts/server.mjs')],
   {...web,PORT:String(port),DDOPS_MFA_KEY:mfa,DDOPS_STORE:store,DDOPS_MAIL_APPROVED:'1',
    SMTP_HOST:'127.0.0.1',SMTP_PORT:'18465',SMTP_TLS:'implicit',SMTP_USER:'isolated',
    SMTP_PASSWORD:auth,SMTP_FROM:'mail@example.invalid',NODE_EXTRA_CA_CERTS:join(root,'root.pem')})
  const origin='http://127.0.0.1:'+port
  await until(async()=>{
   check(proc.exitCode===null,'startup')
   return fetch(origin+'/readyz').then(r=>r.ok).catch(()=>false)
  })
  const call=async(path,status,data,cookie='')=>{
   const r=await fetch(origin+path,{method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,
    headers:{origin,cookie,'x-ddops':'console','content-type':'application/json'},signal:AbortSignal.timeout(30000)})
   check(r.status===status,'response '+r.status)
   return r
  }
  return {proc,call}
 }
 stage='first web instance'
 const a=await website(18470)
 stage='account verification'
 const user={email,password:rand(),terms:policies.hash}
 await a.call('/api/account/signup',202,user)
 await a.call('/api/account/login',401,user)
 const token=await until(()=>inbox.join('\n').match(/#verify=([\w-]{43})/)?.[1])
 await a.call('/api/account/verify',200,{token,password:user.password})
 const session=(await a.call('/api/account/login',200,user)).headers.get('set-cookie').split(';')[0]
 stage='second web instance'
 const b=await website(18471)
 stage='workspace request'
 await a.call('/api/account/request-access',200,{},session)
 await b.call('/api/account/request-access',409,{},session)
 async function viewer(instance){
  const r=await instance.call('/api/account/me',200,null,session)
  const profile=await r.json()
  check(profile.email===email&&profile.role==='viewer','identity')
  check(profile.personalWorkspace&&profile.access?.state==='pending','access request')
  const reports=await instance.call('/api/account/personal-history',200,{},session)
  check((await reports.json()).reports.length===0,'identity')
  await instance.call('/api/account/operations',403,null,session)
  await instance.call('/api/ops/investigations',403,null,session)
  for(const path of ['/access','/settings/security','/dashboard']){
   const response=await instance.call(path,200,null,session)
   check(response.headers.get('content-type')?.startsWith('text/html'),'navigation')
  }
 }
 await viewer(b)
 await stop(a.proc)
 stage='web replacement'
 const c=await website(18470)
 await viewer(c)
 await c.call('/api/account/cancel-access',200,{},session)
 check((await (await b.call('/api/account/me',200,null,session)).json()).access===null,'withdrawal')
 pass('Workspace access persisted across replacement, duplicate refused and withdrawal visible on peer')
 await b.call('/api/logout',204,{},session)
 const denied=await c.call('/api/account/me',401,null,session)
 pass('Verified signup, TLS mail capture, Viewer isolation, session reuse on B and replacement A, logout revocation')
 stage='request correlation'
 process.env.DDOPS_STORE=store
 const {connect}=createRequire(import.meta.url)('../observer/connector.cjs')
 const mcp=await connect()
 let id,span,log,metric
 try{
  const evidence=async response=>{
   const trace_id=response.headers.get('x-trace-id')
   check(/^[a-f0-9]{32}$/.test(trace_id),'missing request trace')
   return until(async()=>{
    const {rows}=await mcp.read('trace_evidence',{trace_id})
    const http=rows.find(x=>x.signal==='trace'&&x.kind==='http'&&x.trace_id===trace_id)
    return http&&rows.some(x=>x.signal==='log'&&x.span_id===http.span_id)&&{http,rows}
   })
  }
  const previous=await evidence(denied)
  const run=previous.http.run
  const counter=async min=>until(async()=>{
   const {rows}=await mcp.read('recent_metrics',{run,metric:'website.requests',limit:10})
   return rows.find(x=>x.result==='4xx'&&x.total>=min&&x.observed_at>=previous.http.observed_at)
  })
  const before=await counter(1)
  const next=await evidence(await c.call('/api/me',401))
  span=next.http
  id=span.trace_id
  log=next.rows.find(x=>x.signal==='log'&&x.span_id===span.span_id&&x.status===401)
  check(span.status===401&&span.run===run&&log?.event==='request.finished','correlation')
  check(next.rows.some(x=>x.operation==='postgres.statement'&&x.parent_id===span.span_id),'database child')
  metric=await counter(before.total+1)
  check(metric.total===before.total+1,'metric delta')
  pass('MCP · HTTP 401, log, PostgreSQL child span and 4xx count '+before.total+' to '+metric.total+' · '+id)
 }finally{await mcp.close()}
 await stop(b.proc)
 await stop(c.proc)
 const records=[span,log,metric].map(event=>{
  const record={id:String(event.id)}
  for(const key of ['signal','service','observed_at','trace_id','span_id','status','ms','group','method','event','level','run','metric','result','total']){
   if(event[key]!=null)record[key]=event[key]
  }
  return record
 })
 stage='worker start'
 const workerEnv={...worker,DDOPS_HOME:root,DDOPS_BRIDGE:'1',DDOPS_AGENT_PORT:'18479',DDOPS_MODEL:''}
 const startWorker=async(key)=>{
  const env=key?{...workerEnv,GROQ_API_KEY:key,DDOPS_KEY_ALIAS:'Staging',DDOPS_RPM:'2',DDOPS_RPD:'2',DDOPS_RP5H:'2'}:workerEnv
  const child=start(local?resolve('agents/.venv/Scripts/python.exe'):'python',[resolve('agents/server.py')],env)
  const call=async(path,data)=>{
   const key=readFileSync(join(root,'backend.key'),'utf8').trim()
   return fetch('http://127.0.0.1:18479'+path,{headers:{authorization:'Bearer '+key,'content-type':'application/json'},
    method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(45000)})
  }
  await until(async()=>{
   check(child.exitCode===null,'worker exited')
   return call('/health').then(r=>r.ok).catch(()=>false)
  })
  return {child,call}
 }
 const first=await startWorker(groq)
 const path='/runs/'+id
 const sources=inference?{model:'groq/openai/gpt-oss-20b'}:{}
 const investigation={id,kind:'auto',question:'Review the observed access denial',records,sources,as_of:new Date().toISOString()}
 stage='investigation'
 for(let i=0;i<2;i++)check((await first.call('/host',investigation)).status===202,'submission')
 async function state(client,expected){
  await until(async()=>{
   const r=await client.call(path)
   check(r.ok,'run read')
   const run=await r.json()
   check(run.state!=='failed','execution')
   return run.state===expected
  },inference?270:120)
 }
 await state(first,'awaiting_review')
 await stop(first.child)
 stage='checkpoint resume'
 const second=await startWorker()
 await state(second,'awaiting_review')
 if(inference){
  stage='provider receipt reconciliation'
  const {output}=await (await second.call(path)).json()
  const ledger=async()=>{
   const response=await second.call('/llm',{run:id})
   check(response.ok,'ledger')
   return response.json()
  }
  const {summary,logs}=await ledger()
  for(const item of [output.ai,output.judge]){
   if(['five_hour_limit','daily_limit','minute_limit'].includes(item?.status)){
    console.error('Staging quota enforced',item.status,Number(item.retry_seconds)||'unknown delay')
    throw Error('provider count')
   }
  }
  check(summary.n===2&&summary.ok===2&&summary.bad===0&&logs.length===2,'provider count')
  check(new Set(logs.map(row=>row.provider)).size===2,'provider ids')
  for(const [role,item] of [['diagnosis',output.ai],['judge',output.judge]]){
   const r=item?.receipt
   const row=logs.find(entry=>entry.role===role)
   check(row&&item.status==='responded'&&row.http===200&&row.status==='responded'&&row.provider&&
    row.provider===r?.provider_id&&row.id===r.request_id&&row.run===id&&row.model==='openai/gpt-oss-20b'&&
    Number.isInteger(row.prompt)&&Number.isInteger(row.completion)&&row.prompt===r.input_tokens&&
    row.completion===r.output_tokens&&row.total===row.prompt+row.completion&&
    Number.isFinite(row.latency)&&row.latency===r.elapsed_ms&&Number.isFinite(row.usd)&&
    row.usd===r.estimated_usd&&/^[0-9a-f]{32}$/.test(row.trace)&&item.data.refs.length>0,'provider receipt')
   pass('Groq '+role+' · HTTP 200 · '+row.prompt+' input · '+row.completion+' output · '+row.latency+' ms')
  }
  const again=await ledger()
  check(again.summary.n===2&&again.summary.total===summary.total&&
   summary.total===logs[0].total+logs[1].total&&output.report?.judge_state==='responded','usage')
  pass('Two provider receipts matched the saved report, traces and usage after replacement and refresh')
 }
 const decision={reviewer:'staging-check',choice:'reject',reason:'No changes in a staging rehearsal'}
 check((await second.call(path+'/review',decision)).status===202,'review')
 await state(second,'reject')
 check((await second.call(path+'/review',decision)).status===409,'duplicate review')
 const history=await (await second.call(path+'/history')).json()
 for(const node of ['log','metric','trace','diagnosis','judge','reporter']){
  check(history.some(x=>x.node===node&&x.phase==='finished'),'agent history')
 }
 check(history.filter(x=>x.node==='reporter'&&x.phase==='finished').length===1,'report count')
 await stop(second.child)
 for(const f of ['runs.db','groq.db','checkpoints.db','data/ddops.db'])check(!existsSync(join(root,f)),'fallback')
 pass('LangGraph review resumed on replacement worker, one report, duplicate review denied, no application SQLite fallback')
}
try{await main()}catch(e){
 const reason=/^(access request|navigation|withdrawal|metric delta|provider receipt|provider count|provider ids|agent history|usage|ledger|response [0-9]{3}|startup|Deadline|correlation|database child|missing request trace|worker exited|execution|submission|review|report count|identity|profile|target|Database unavailable|Database statement refused)$/.test(e.message)?' '+e.message:''
 console.error('Rehearsal stopped at '+stage+reason)
 process.exitCode=1
}finally{
 for(const proc of processes)await stop(proc)
 mail?.close()
}
