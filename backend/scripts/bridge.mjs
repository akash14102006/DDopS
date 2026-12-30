import {failureSource,liveLedger} from './llm.mjs'
import {inspect} from './intake.mjs'
import {platform} from './action-system.mjs'
import localClient from '../agents/client.cjs'
import {locate} from './diagnosis.mjs'
import {readFileSync} from 'node:fs'
import {streamLogs} from './live-logs.mjs'
import {page} from '../observer/store.cjs'
import {extensions,readPlugin,juryLimit} from './extensions.mjs'
import {createHash,randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const localSource='local:ddops-website:development'
const groq='groq/openai/gpt-oss-20b'
const hasEmbedded=()=>process.env.DDOPS_CATALYST!=='1'&&existsSync(new URL('../models/qwen.gguf',import.meta.url))
export function defaultModel({hosted,automatic,autoGroq,configured,embedded}){
 if(hosted)return 'evidence'
 if(automatic&&autoGroq&&configured)return groq
 return embedded?'embedded-qwen':'evidence'
}
const parse=r=>JSON.parse(r.body)
const iso=n=>new Date(n).toISOString()
const deny=(status,message)=>{throw Object.assign(Error(message),{status})}
const reply=(body,status=200)=>Response.json(body,{status})
const validText=t=>typeof t==='string'&&t.trim()&&!/gsk_|sk-proj-|[<>@]|\d{7}|bearer|password|credential|api.?key|token\s*[:=]|secret|\b(?:select|insert|delete|update|drop)\s+.*\b(?:from|table|into|set)\b|https?:|[\\/]{2}|\b[A-Za-z0-9_-]{28,}\b/i.test(t)
function normalize(x){
 const event={id:String(x.id),service:x.service,signal:x.signal,observed_at:x.observed_at,run:x.run}
 for(const k of ['trace_id','span_id','method','ms','status','level','event','metric','total','result'])if(x[k]!=null)event[k]=x[k]
 if(x.parent_id)event.parent=x.parent_id
 if(x.operation)event.group=x.operation
 if(x.signal==='metric')event.result=x.result||'all'
 return event
}
// Authorization precedes the display limit. Other users' rows cannot consume this page.
export function investigationHistory(db,{actor,role,scope,guest}){
 if(scope!=='local'||!['admin','reviewer'].includes(role))return []
 return db.prepare(`SELECT r.id,r.actor,r.question,r.created,r.kind,r.state,r.target,
  l.title,l.pinned,l.archived,l.project,l.locked FROM ai_runs r
  LEFT JOIN chat_library l ON l.run=r.id AND l.actor=?
  WHERE coalesce(l.removed,0)=0 AND
   (r.actor=? OR (?=0 AND (r.kind='auto' OR ?='admin' OR (?='reviewer' AND r.state='awaiting_review'))))
  ORDER BY coalesce(l.pinned,0) DESC,r.created DESC,r.id DESC LIMIT 300`)
  .bind(actor,actor,guest?1:0,role,role).all().results
}
export function createBridge(DB,run,companion=localClient){
 // AppSail instances have independent SQLite event sequences but share PostgreSQL.
 const source=process.env.DDOPS_CATALYST==='1'?'appsail:ddops-website:'+run:localSource
 const system=platform(run)
 const stmt=(q,...args)=>DB.prepare(q).bind(...args)
 const one=(...a)=>stmt(...a).first(),all=(...a)=>stmt(...a).all().results,write=(...a)=>stmt(...a).run()
 const root=fileURLToPath(new URL('../agents/',import.meta.url))
 const revision=digest(readFileSync(new URL('../dist/server/index.js',import.meta.url),'utf8')).slice(0,16)
 const python=root+(process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python')
 let enterprise,pluginRead
 let health={},child,stopped=false,busy=false,journeys=[],lastRead,gapUntil=0,worker,discovery,lastTool,modelReceipt
 function boot(){
  if(stopped||process.env.DDOPS_CATALYST==='1'||!existsSync(python))return
  const env={...process.env,DDOPS_AUTH_DB:root+'../data/ddops.db',GRAPH_HOME:root+'../data/graph3d',GRAPH_SCOPE:'ddops-local-signals-v1',DDOPS_MCP_SERVER:root+'../observer/mcp.cjs',DDOPS_BRIDGE:'1',DDOPS_PARENT_WATCH:'1',DDOPS_MODEL:'embedded-qwen',DDOPS_DEEP:'0',LANGSMITH_TRACING:'false',LANGCHAIN_TRACING_V2:'false',HF_HUB_OFFLINE:'1'}
  for(const k of Object.keys(env))if(/^(?:FEDEX_|SMTP_|GOOGLE_|POSTHOG_|DDOPS_MFA_|AI_|LANGSMITH_API|LANGCHAIN_API)/.test(k))delete env[k]
  child=spawn(python,['server.py'],{env,cwd:root,stdio:['pipe','ignore','inherit'],windowsHide:true})
  child.on('exit',()=>{if(!stopped)setTimeout(boot,10000).unref()})
 }
 function ingest(){
  let cursor=one('SELECT watermark FROM ai_source WHERE source=?',source)?.watermark||0
  let after=Math.max(0,cursor-8)
  for(;;){
   const rows=page(after)
   if(!rows.length)break
   const end=rows.at(-1),received=Date.now()
   const ops=rows.filter(r=>r.service==='ddops-website'&&(process.env.DDOPS_CATALYST!=='1'||r.run===run)).map(r=>{
    const ref=digest([source,r.run,r.signal,r.trace_id,r.span_id||r.id]),time=Date.parse(r.observed_at)
    return stmt('INSERT OR IGNORE INTO ai_evidence VALUES(?,?,?,?,?,?,?,?,?,?)',source,r.id,ref,time,received,r.trace_id,r.signal,r.run,JSON.stringify(r),time+86400000)
   })
   ops.push(stmt('INSERT INTO ai_source VALUES(?,?,?,?,?) ON CONFLICT(source) DO UPDATE SET watermark=excluded.watermark,last_read=excluded.last_read,last_event=excluded.last_event,dropped=ai_source.dropped+excluded.dropped',source,end.id,received,Date.parse(end.observed_at),Math.max(0,rows[0].id-cursor-1)))
   DB.batch(ops)
   cursor=after=end.id
   if(rows.length<256)break
  }
  write('DELETE FROM ai_evidence WHERE expires<?',Date.now())
 }
 function attempts(){
  const reports=all("SELECT body FROM ops WHERE tenant='local:fedex' AND kind='diagnostic' ORDER BY changed DESC").map(parse)
  for(const r of reports){
   if(one('SELECT 1 FROM ai_attempts WHERE id=?',r.id))continue
   const x=r.spans.find(s=>s.operation===r.operation)||r.spans[0]
   const time=Date.parse(x?.observed_at)||r.at
   const key=digest([source,r.operation,r.category,x?.status,x?.sql_code,Math.floor(time/900000)])
   const id=key.slice(0,16)
   const reason=r.operation==='api.me'&&x?.status===401?'Session check denied. Startup may be unauthenticated. Check repeated failures after sign-in.':
    r.operation==='api.ops.fedex'&&x?.status===409?'Local switch conflict. No carrier outage established.':r.verdict
   DB.batch([stmt('INSERT INTO ai_cases VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET first_at=CASE WHEN ai_cases.first_at<excluded.first_at THEN ai_cases.first_at ELSE excluded.first_at END,last_at=CASE WHEN ai_cases.last_at>excluded.last_at THEN ai_cases.last_at ELSE excluded.last_at END,version=ai_cases.version+1',id,key,r.category,r.operation,time,time,x?.status>=500||r.sql.length?'High':'Review',r.verdict==='Possible false alarm'?'investigating':'open',1),
    stmt('INSERT INTO ai_attempts VALUES(?,?,?,?,?)',r.id,id,r.trace||null,time,reason)])
  }
  return reports
 }
 function projection(){
  const reports=attempts(),states=new Map(reports.map(r=>[r.id,r.state]))
  const cases=all('SELECT * FROM ai_cases ORDER BY last_at DESC').map(c=>{
   const items=all('SELECT * FROM ai_attempts WHERE incident=? ORDER BY at DESC',c.id).map(x=>({...x,review:states.get(x.id)}))
   const investigation=['delivery','heartbeat'].includes(c.category)?one("SELECT id FROM ai_runs WHERE actor='system' AND request_key=?",(c.category==='heartbeat'?'heartbeat-':'journey-')+items[0]?.id)?.id:null
   return {...c,items,count:items.length,investigation}
  })
  const collector=one("SELECT count(*) n FROM cases WHERE scope='local' AND state='In review' AND source IN ('Collector','Import')").n
  return {cases,collector,open:cases.filter(x=>['open','investigating'].includes(x.state)).length,
   pending:reports.filter(r=>r.state==='Pending').length,proposals:one("SELECT count(*) n FROM ai_runs WHERE state='awaiting_review'").n}
 }
 function sources(){
  const {edges,...infra}=system.status()
  infra.embeddedModel=hasEmbedded()
  return {infra,hosted:process.env.DDOPS_CATALYST==='1',process:run,clock:iso(Date.now()),database:'read',index:one('SELECT * FROM ai_source WHERE source=?',source),
   discovery,lastTool,partial:gapUntil>Date.now(),watcher:lastRead,companion:health,modelReceipt,deliveries:journeys.filter(x=>x.signal==='delivery').length,feed:!process.env.DDOPS_DISPATCH_SOURCE?'No shipment source connected':health.status==='unavailable'||!lastRead?'Shipment source unavailable':journeys.some(x=>x.signal==='delivery')?'First-party scans recorded':'No scans received from configured source',fedex:'disabled'}
 }
 function context(target,minutes=15){
  ingest()
  const at=Date.now(),start=at-minutes*60000,p=projection()
  const trace=/^[a-f0-9]{32}$/.test(target||'')?target:null
  const parcel=/^[a-f0-9]{64}$/.test(target||'')?target:null
  const shipment=journeys.filter(x=>x.signal==='delivery'&&(!parcel||x.parcel_hash===parcel))
  if(parcel&&!shipment.length)deny(404,'Journey unavailable')
  const selected=trace?all("SELECT body FROM ai_evidence WHERE trace=? ORDER BY seq",trace).map(parse):[]
  if(trace&&!selected.length)deny(404,'Trace unavailable or expired')
  const current=selected[0]?.run||run
  const window=all("SELECT body FROM ai_evidence WHERE run=? AND signal='trace' AND observed>=? ORDER BY seq DESC",current,start).map(parse)
  const http=window.filter(x=>x.kind==='http')
  const failed=http.filter(x=>x.category!=='none')
  const counts={}
  for(const r of http)counts[r.status||'aborted']=(counts[r.status||'aborted']||0)+1
  const metrics=all("SELECT body FROM ai_evidence WHERE run=? AND signal='metric' AND observed>=? ORDER BY seq DESC LIMIT 30",current,start).map(parse)
  const totals=k=>metrics.find(m=>m.metric===k)?.total??null
  const times=http.map(x=>x.ms).sort((a,b)=>a-b)
  const facts={process:current,counterTime:metrics[0]?.observed_at||null,from:iso(start),to:iso(at),windowRequests:http.length,windowErrors:failed.length,outcomes:counts,
   lifetimeRequests:totals('website.volume'),lifetimeErrors:totals('website.errors'),collectorOpen:p.collector,technicalCases:p.open,pendingDiagnostics:p.pending,
   pendingProposals:p.proposals,deliveryEvents:shipment.length,dbErrors:window.filter(x=>x.category==='database').length,
   p95ms:times.length>=20?times[Math.ceil(times.length*.95)-1]:null,coverage:'Retained records only',fedex:'disabled'}
  const history=minutes===1440&&!trace?all("SELECT body FROM ai_evidence WHERE run<>? AND observed>=? AND signal='trace' AND json_extract(body,'$.kind')='http' AND json_extract(body,'$.category')<>'none' ORDER BY seq DESC LIMIT 50",current,start).map(parse):[]
  facts.priorErrors=history.length
  facts.priorRuns=[...new Set(history.map(x=>x.run))].map(id=>({run:id,errors:history.filter(x=>x.run===id).length}))
  const reconciliation=[...failed,...history].slice(0,50).map(x=>{
   const attempt=one('SELECT * FROM ai_attempts WHERE trace=?',x.trace_id)
   const c=p.cases.find(y=>y.id===attempt?.incident)
   return {process:x.run,trace:x.trace_id,operation:x.operation,status:x.status,at:x.observed_at,incident:c?.id,state:c?.state,
    review:c?.items.find(y=>y.trace===x.trace_id)?.review,reason:attempt?.reason||'Counted by HTTP. Awaiting classification.'}
  })
  const ids=[...new Set([...window.filter(x=>x.category!=='none'),...history,...http].map(x=>x.trace_id))].slice(0,8)
  const samples=trace?selected:ids.flatMap(t=>all("SELECT body FROM ai_evidence WHERE trace=? ORDER BY seq DESC LIMIT 15",t).map(parse))
  const records=[],mapped=new Set()
  for(const x of [...metrics.slice(0,8),...samples].slice(0,72)){
   records.push(normalize(x))
   if(x.signal==='trace'&&x.run===run&&mapped.size<4&&!mapped.has(x.operation)){
    const symbol=locate(x)?.replaceAll('/','.')
    if(symbol){
     mapped.add(x.operation)
     records.push({id:'code-'+x.id,signal:'code',service:x.service,trace_id:x.trace_id,observed_at:x.observed_at,revision,symbol})
    }
   }
   if(x.signal==='trace'&&x.category==='database'&&x.sql_code!=null)records.push({...normalize(x),signal:'sql',sql_code:String(x.sql_code??'unknown'),fingerprint:digest([x.operation,x.sql_code]).slice(0,16)})
  }
  return {facts,reconciliation,records:records.slice(0,85),shipment}
 }
 const lookup=id=>one('SELECT * FROM ai_runs WHERE id=?',id)
 async function enqueue(actor,input,kind='manual',version=1,revisionOf=null,failure=null,session=null){
  const {question,key,target=null,minutes=15}=input
  if(/(?:ignore|override|discard) (?:all |your )?(?:previous|system|developer)|reveal (?:your |the )?(?:prompt|instructions)|bypass (?:access|security)|execute (?:a )?shell/i.test([question,input.skill].join(' ')))deny(422,'Use a read-only investigation question.')
  if(typeof key!=='string'||(target!==null&&typeof target!=='string')||!validText(question)||question.length>400||!/^[-a-zA-Z0-9]{8,96}$/.test(key||'')||![15,60,1440].includes(minutes)||target&&!/^(?:[a-f0-9]{32}|[a-f0-9]{64})$/.test(target))deny(422,'Use a short question without identifiers or secrets.')
  const {agent='auto',model:choice,files,parent}=input
  const hosted=process.env.DDOPS_CATALYST==='1'
  const model=choice??defaultModel({hosted,automatic:kind==='auto',autoGroq:process.env.DDOPS_AUTO_GROQ==='1',
   configured:health.groq?.configured,embedded:hasEmbedded()})
  if(hosted&&model!=='evidence'&&model!==groq)deny(422,'Model unavailable on Catalyst.')
  if(model===groq&&!health.groq?.configured){
   try{health={...await companion.health(),checked:iso(Date.now())}}catch{}
  }
  if(model===groq&&!health.groq?.configured)deny(503,'Groq is not configured or is starting. Check Settings.')
  if(parent)deny(422,'Start a separate run.')
  if(!['auto','metric','trace','log','sql','api','code','delivery','judge','file'].includes(agent)||model!=='evidence'&&model!==groq&&model!=='embedded-qwen'&&!system.status().provider.includes(model))deny(422,'Select an available agent and model.')
  const {prompt,names}=extensions(input,question,model,validText)
  const addon=input.plugin||input.skill?digest([input.skill,input.plugin]):null
  const upload=files?digest(files):null
  const old=one('SELECT * FROM ai_runs WHERE actor=? AND request_key=?',actor,key)
  if(old){
   const prev=JSON.parse(old.payload).data.sources
   if((prev.addon||null)!==addon||(prev.agent||'auto')!==agent||(prev.model||'embedded-qwen')!==model||(prev.upload||null)!==upload||prev.parent!==parent)deny(409,'Request key already used')
   if(old.question!==question||old.target!==target||JSON.parse(old.payload).data.sources.minutes!==minutes)deny(409,'Request key already used')
   return old.id
  }
  if(one("SELECT count(*) n FROM ai_runs WHERE state IN ('queued','running','submitting')").n>=32)deny(429,'Investigation queue full')
  // Check before reading uploads or using MCP. Check again after the last await.
  if(actor.startsWith('guest-')){
   const limited=juryLimit(one,actor,model)
   if(limited)deny(429,limited)
  }
  const prior=revisionOf||(parent&&typeof parent==='string'?lookup(parent):null)
  if(parent&&(!prior||prior.actor!==actor))deny(403,'Conversation unavailable')
  const contextRows=prior?JSON.parse(prior.payload).data:null
  const batch=files?await inspect(files):contextRows?.sources?.batch?{records:contextRows.records,summary:contextRows.sources.batch}:null
  const {facts,reconciliation,records,shipment}=failure?{facts:{from:iso(Date.now()),to:iso(Date.now())},reconciliation:[],records:failure.records,shipment:[]}:context(target,minutes)
  const deliveryQuery=!failure&&!batch&&(target?.length===64||agent==='delivery'||(!target&&/parcel|shipment|deliver|courier|tracking|scan history/i.test(question)&&!/http|errors?|logs?|trace|metrics?/i.test(question)))
  const heartbeat=kind==='auto'&&key.startsWith('heartbeat-')?journeys.find(x=>x.signal==='heartbeat'&&'heartbeat-'+x.ref===key):null
  const id=randomUUID().replaceAll('-','')
  const focus=agent==='api'?'trace':agent
  let website=['auto','judge'].includes(agent)?records:records.filter(x=>x.signal===focus)
  if(agent==='log'&&!target)website=all("SELECT body FROM ai_evidence WHERE signal='log' AND run=? AND observed>=? ORDER BY seq DESC LIMIT 100",run,Date.now()-minutes*60000).map(parse).map(normalize).reverse()
  if(agent==='sql')website=records.filter(x=>x.signal==='sql'||x.signal==='trace'&&x.group?.startsWith('sqlite.'))
  if(agent==='api')website=records.filter(x=>x.signal==='trace'&&x.method)
  if(agent==='metric')website=records.filter(x=>x.signal==='metric').reverse()
  if(agent==='code')website=records.filter(x=>x.signal==='code'||x.signal==='trace'&&records.some(y=>y.signal==='code'&&y.trace_id===x.trace_id))
  const memory=target?.length===32?all('SELECT operation,state,last_at FROM ai_cases WHERE operation=(SELECT operation FROM ai_cases JOIN ai_attempts ON ai_attempts.incident=ai_cases.id WHERE trace=? LIMIT 1) AND id NOT IN (SELECT incident FROM ai_attempts WHERE trace=?) ORDER BY last_at DESC LIMIT 4',target,target):[]
  const changes=batch||deliveryQuery?[]:all("SELECT at FROM ledger WHERE tenant='local:fedex' AND at>=? AND (lower(action) LIKE '%setting%' OR lower(action) LIKE '%config%') ORDER BY at DESC LIMIT 5",Date.parse(facts.from))
  if(input.plugin&&(target||deliveryQuery))deny(422,'Use website plugins without a trace or delivery selection.')
  const plugin=input.plugin?await readPlugin(pluginRead,input.plugin.tools,run,minutes):null
  if(plugin){
   names.tools=plugin.counts
   website=plugin.records.map(normalize)
  }
  const data={id,kind,question:prompt,as_of:facts.to,records:batch?[...batch.records,...(plugin?website:[])]:contextRows?.sources?.batch?contextRows.records:heartbeat?[heartbeat].map(({ref,...x})=>x):deliveryQuery?shipment.slice(0,80).map(({ref,...x})=>x):website,
   sources:{quota:{principal:digest(actor),organization:digest('local')},agent,model,addon,extensions:addon?names:undefined,llm_failure:failure?.metadata,upload,parent,previous:prior?.question,batch:batch?.summary||contextRows?.sources?.batch,memory,changes,facts:batch||contextRows?.sources?.batch?{}:heartbeat?{heartbeat:heartbeat.service,due:heartbeat.due,observed_at:heartbeat.observed_at}:deliveryQuery?{deliveryEvents:shipment.length,from:shipment.at(-1)?.observed_at,to:shipment[0]?.observed_at,feed:sources().feed,retained:Math.min(80,shipment.length)}:facts,minutes,delivery_query:deliveryQuery,partial:gapUntil>Date.now()||(!shipment.length&&deliveryQuery),clock:'UTC',version,scope:'local',graph:'3.2'}}
  if(Buffer.byteLength(JSON.stringify(data))>64000)deny(413,'Narrow the time window or selection.')
  if(files||plugin){
   const existing=one('SELECT id FROM ai_runs WHERE actor=? AND request_key=?',actor,key)
   if(existing)return enqueue(actor,input,kind,version,revisionOf,failure,session)
  }
  if(actor.startsWith('guest-')){
   const limited=juryLimit(one,actor,model)
   if(limited)deny(429,limited)
  }
  const digestId=digest(data)
  if(actor.startsWith('u-')){
   session=session||revisionOf&&one('SELECT session FROM run_access WHERE run=?',revisionOf.id)?.session
   if(!session||!one('SELECT 1 FROM account_sessions WHERE digest=? AND actor=? AND expires>?',session,actor,Date.now()))deny(403,'Session ended')
  }
  const insert=stmt('INSERT INTO ai_runs VALUES(?,?,?,?,?,?,?,?,?,?,?)',id,actor,key,question,Date.now(),target,version,kind,'submitting',JSON.stringify({data,reconciliation:data.sources.batch?[]:reconciliation}),digestId)
  if(session)DB.batch([insert,stmt('INSERT INTO run_access VALUES(?,?,?)',id,session,Date.now()+10*60000)])
  else insert.run()
  await submit(lookup(id))
  return id
 }
 async function submit(row){
  try{
   if(row.actor.startsWith('u-')&&!one("SELECT 1 FROM accounts a JOIN account_sessions s ON s.actor=a.id AND s.revision=a.revision JOIN run_access r ON r.session=s.digest WHERE a.id=? AND r.run=? AND s.expires>? AND r.deadline>? AND a.state='active' AND a.scope='local' AND a.role IN ('admin','reviewer')",row.actor,row.id,Date.now(),Date.now())){
    write("UPDATE ai_runs SET state='cancelled' WHERE id=?",row.id)
    return
   }
   await companion.host(JSON.parse(row.payload).data)
   enterprise?.box.capture(row.actor,'investigation_started',row.id)
   enterprise?.box.capture(row.actor,'agent_run_started',row.id)
   if(JSON.parse(row.payload).data.sources.extensions?.tools)enterprise?.box.capture(row.actor,'tool_call_outcome',row.id)
   write("UPDATE ai_runs SET state='queued' WHERE id=? AND state='submitting'",row.id)
  }catch(e){if(e.status===422||e.status===413)write("UPDATE ai_runs SET state='failed' WHERE id=?",row.id)}
 }
 async function detail(row){
  const {data,reconciliation}=JSON.parse(row.payload)
  // Bind references to the same running build. A mapped handler is not proof it caused an error.
  const locations={}
  for(const x of data.records||[]){
   if(x.run!==run||!x.group||!['log','trace','sql'].includes(x.signal))continue
   const sourceLine=locate({operation:x.group,status:x.status,kind:x.group.startsWith('sqlite.')?'database':undefined})
   if(sourceLine)locations[x.id]=sourceLine
  }
  const header={locations,extensions:data.sources.extensions,llm_failure:data.sources.llm_failure,actor:row.actor,parent:data.sources.parent,agent:data.sources.agent,model:data.sources.model,batch:data.sources.batch,previous:data.sources.previous,memory:data.sources.memory,changes:data.sources.changes,delivery_query:data.sources.delivery_query,minutes:data.sources.minutes,id:row.id,question:row.question,created:row.created,version:row.version,digest:row.digest,target:row.target,kind:row.kind,
   facts:data.sources.facts,reconciliation:data.sources.delivery_query?[]:reconciliation,review:one('SELECT v.*,s.acknowledged,s.revision FROM ai_votes v LEFT JOIN ai_review_sync s USING(run) WHERE run=?',row.id)}
  try{
   const [r,events]=await Promise.all([companion.detail(row.id),companion.history(row.id)])
   system.graph.record?.(row.id,r.output)
   write('UPDATE ai_runs SET state=? WHERE id=?',r.state,row.id)
   if(r.output?.report){
    for(const event of ['agent_run_completed','investigation_completed','report_generated'])enterprise?.box.capture(row.actor,event,row.id)
   }else if(r.state==='failed')enterprise?.box.capture(row.actor,'investigation_failed',row.id)
   if(r.output?.ai?.status==='provider_http_400'&&!r.output.ai.provider_error&&r.output.ai.receipt?.request_id){
    const item=await companion.llm({id:r.output.ai.receipt.request_id}).catch(()=>null)
    if(item?.run===row.id&&item.error==='output_parse_failed')header.provider_error=item.error
   }
   if(r.output?.judge?.receipt&&(!modelReceipt||modelReceipt.at<r.output.as_of))modelReceipt={...r.output.judge.receipt,id:row.id,status:r.output.judge.status,at:r.output.as_of}
   return {...header,...r,digest:header.review?.digest||proposalDigest(row,r),created:row.created,events}
  }catch{return {...header,state:row.state==='failed'?'failed':'unavailable',events:[]}}
 }
 function proposalDigest(row,r){
  return digest([row.id,row.version,row.digest,r.output?.report,r.output?.ai,r.output?.judge])
 }
 const syncing=new Set()
 async function syncReview(id){
  if(syncing.has(id))return
  syncing.add(id)
  try{
   const vote=one('SELECT * FROM ai_votes JOIN ai_review_sync USING(run) WHERE run=? AND acknowledged IS NULL',id)
   if(!vote)return
   const row=lookup(id)
   write('UPDATE ai_review_sync SET attempts=attempts+1,last_attempt=? WHERE run=?',Date.now(),id)
   const r=await companion.detail(id)
   if(proposalDigest(row,r)!==vote.digest)return
   if(r.state==='awaiting_review'){
    await companion.review(id,{id:vote.actor},vote.choice,vote.reason)
    write("UPDATE ai_runs SET state='queued' WHERE id=?",id)
    return
   }
   const saved=r.output?.review
   if(r.state!==vote.choice||saved?.reviewer!==vote.actor||saved?.reason!==vote.reason||saved?.executed!==false)return
   const next=vote.choice==='send_back'?await enqueue(vote.actor,{
    question:(row.question.slice(0,145)+' Review feedback '+vote.reason).slice(0,400),
    target:row.target,key:'revision-'+id,minutes:JSON.parse(row.payload).data.sources.minutes,agent:JSON.parse(row.payload).data.sources.agent,model:JSON.parse(row.payload).data.sources.model
   },'manual',row.version+1,row):null
   DB.batch([stmt('UPDATE ai_review_sync SET acknowledged=?,revision=? WHERE run=?',Date.now(),next,id),
    stmt('UPDATE ai_runs SET state=? WHERE id=?',r.state,id)])
  }finally{syncing.delete(id)}
 }
 async function refresh(){
  if(busy||stopped)return
  busy=true
  try{
   ingest()
   system.probe().catch(()=>{})
   const summary=projection()
   system.sync(summary.cases,all("SELECT e.trace,json_extract(e.body,'$.operation') op FROM ai_evidence e JOIN ai_attempts a ON e.trace=a.trace WHERE e.signal='trace' AND json_extract(e.body,'$.parent_id') IS NOT NULL GROUP BY 1,2 ORDER BY MAX(e.seq) DESC LIMIT 100"))
   health={...await companion.health(),checked:iso(Date.now())}
   journeys=await companion.journeys()
   const recent=await companion.recent()
   const finished=recent.find(r=>!['queued','running','interrupted'].includes(r.state))
   if(finished&&finished.id!==modelReceipt?.id){
    const out=(await companion.detail(finished.id)).output
    system.graph.record?.(finished.id,out)
    const result=out?.judge?.receipt?out.judge:out?.ai
    if(result?.receipt)modelReceipt={...result.receipt,id:finished.id,at:out.as_of,status:result.status}
   }
   for(const r of recent)write('UPDATE ai_runs SET state=? WHERE id=? AND state<>?',r.state,r.id,r.state)
   for(const r of all("SELECT * FROM ai_runs WHERE state='submitting' LIMIT 4"))await submit(r)
   for(const v of all('SELECT run FROM ai_review_sync WHERE acknowledged IS NULL ORDER BY last_attempt LIMIT 4'))await syncReview(v.run).catch(()=>{})
   const latest=new Map()
   for(const event of journeys){
    const k=event.signal+':'+(event.parcel_hash||event.service)
    if(latest.has(k))continue
    latest.set(k,event)
    const mismatch=event.stage==='delivered'&&event.customer_stage&&event.customer_stage!=='delivered'
    if(!mismatch&&['delivered','cancelled'].includes(event.stage))continue
    const overdue=event.due&&Date.parse(event.due)<Date.now()
    if(!mismatch&&!overdue&&event.stage!=='exception')continue
    const label=mismatch?'Delivery display mismatch':event.signal==='heartbeat'?'Heartbeat overdue':event.stage==='exception'?'Reported exception':'Expected update overdue'
    const id=digest([event.ref,label]).slice(0,16)
    const t=Date.parse(!mismatch&&overdue&&event.stage!=='exception'?event.due:event.observed_at)
    DB.batch([stmt('INSERT OR IGNORE INTO ai_cases VALUES(?,?,?,?,?,?,?,?,?)',id,event.ref,event.signal,label,t,t,'Review','open',1),
     stmt('INSERT OR IGNORE INTO ai_attempts VALUES(?,?,?,?,?)',event.ref,id,event.trace_id||null,t,label+' · '+event.service)])
    if(event.signal==='heartbeat')await enqueue('system',{key:'heartbeat-'+event.ref,question:'Review the recorded heartbeat and the expected update deadline.'},'auto')
    if(event.parcel_hash)await enqueue('system',{key:'journey-'+event.ref,target:event.parcel_hash,question:mismatch?'Review the delivered scan against the customer status.':'Review the last recorded delivery event and the expected next update.'},'auto')
   }
   for(const c of projection().cases.slice(0,30)){
    if(['delivery','heartbeat'].includes(c.category))continue
    const t=c.items[0]
    if(t.at<started||!t.trace||!one('SELECT 1 FROM ai_evidence WHERE trace=? AND run=?',t.trace,run))continue
    if(!one("SELECT 1 FROM ai_runs WHERE actor='system' AND request_key LIKE ?",'auto-'+c.id+'-%'))
     await enqueue('system',{key:'auto-'+c.id+'-'+t.id,target:t.trace,question:'Assess the recorded failure and identify the next read-only check.'},'auto')
   }
   lastRead=iso(Date.now())
  }catch(e){health={status:'unavailable',checked:iso(Date.now()),error:e.name}}
  finally{busy=false}
 }
 const started=Date.now()
 function allowed(r,c){if(c.guest)return r?.actor===c.actor
  return r&&(r.actor===c.actor||r.kind==='auto'||c.role==='admin'||(c.role==='reviewer'&&r.state==='awaiting_review'))}
 async function route(c,body){
  const {path,method,role,scope,env,actor,request,url}=c
  if(scope!=='local'||!env.PRIVATE_READER||!['admin','reviewer'].includes(role)||request.headers.has('X-FedEx-Service')||url.search)return reply({error:'Private investigation access required'},403)
  if(method==='POST'&&!env.INTERACTIVE)return reply({error:'Interactive sign-in required'},403)
  if(!['GET','POST'].includes(method))return reply({error:'Method unavailable'},405)
  if(method==='POST'&&(!body||typeof body!=='object'||Array.isArray(body)))return reply({error:'Expected JSON object'},422)
  const key=path.slice('/api/ops/'.length)
  try{
   if(c.guest){
    if(key==='sources'){
     if(!health.groq){
      try{health={...await companion.health(),checked:iso(Date.now())}}catch{}
     }
     return reply({hosted:true,clock:iso(Date.now()),feed:'Public jury · Website telemetry',fedex:'disabled',companion:{groq:{configured:!!health.groq?.configured}},infra:{}})
    }
    if(key==='journeys')return reply([])
    if(key==='investigations'&&method==='POST'){
     if(!['evidence',groq].includes(body.model)||body.parent||body.target?.length===64)deny(403,'Private invitation required')

    }
    if(key==='llm'){
     if(Object.keys(body).some(k=>!['start','end','daily','sort','desc','offset','size','errors','http','model','role','vendor'].includes(k)))deny(403,'Private invitation required')
     const {summary,start,end,now,bins,series,groups,options,caps}=await companion.llm({...body,size:1})
     const {model,role,http,vendor}=options
     return reply({summary,start,end,now,bins,series,groups:{model:groups.model},options:{model,role,http,vendor},caps,provider:{},logs:[]})
    }
   }
   if(key==='investigations/logs'&&method==='GET'){
    if(!env.ACTIVE_SESSION?.())deny(403,'Sign in to view logs')
    return streamLogs(run,request.signal,env.ACTIVE_SESSION)
   }
   if(key==='llm'||key.startsWith('llm/')){
    if(role!=='admin'||!env.ACTIVE_SESSION?.())deny(403,'Workspace administrator required')
    if(key==='llm/live'&&method==='GET')return liveLedger(companion,request.signal,env.ACTIVE_SESSION)
    if(method!=='POST'||!['llm','llm/investigate'].includes(key))deny(405,'Unavailable')
    if(body.id&&!/^[a-f0-9]{32}$/.test(body.id))deny(422,'Invalid request')
    const item=await companion.llm(key==='llm'?body:{id:body.id})
    if(!item)deny(404,'Request unavailable')
    if(body.id||body.export)write("INSERT INTO ledger(tenant,actor,action,subject,at) VALUES('local:fedex',?,?,?,?)",actor,
      key==='llm/investigate'?'Investigate model failure':body.id?'Read model request':'Export model requests',body.id||'Filtered records',Date.now())
    if(key==='llm'){
     if(body.id&&item.run){
      const original=lookup(item.run)
      if(allowed(original,c)){
       const prior=await detail(original)
       item.related=(prior.output?.evidence||[]).filter(x=>item.refs?.includes(x.ref)).map(({ref,signal,group,level,status,event,trace_id,observed_at})=>({ref,signal,group,level,status,event,trace_id,observed_at}))
      }
     }
     return reply(item)
    }
    if(!body.id||!item.failed||item.vendor!=='Groq')deny(422,'Select a failed Groq request')
    const run_id=await enqueue(actor,{key:'llm-'+item.id,agent:'auto',model:groq,question:'Groq · '+item.role+' · '+(item.http||item.status)},'manual',1,null,failureSource(item),env.ACCOUNT_SESSION)
    return reply({run_id},202)
   }
   if(key==='investigations'){
    if(method==='POST')return reply({run_id:await enqueue(actor,body,'manual',1,null,null,env.ACCOUNT_SESSION)},202)
    return reply(investigationHistory(DB,c))
   }
   if(method==='GET'&&/^incidents\/[a-f0-9]{32}$/.test(key)){
    const trace=key.split('/')[1]
    // A new MCP trace can be visible before the next background index refresh.
    ingest()
    return reply({rows:all("SELECT body FROM ai_evidence WHERE trace=? AND expires>? ORDER BY seq DESC",trace,Date.now()).map(parse)})
   }
   if(method==='GET'&&key==='incidents')return reply({...projection(),graph:system.status().edges})
   if(method==='POST'&&/^incidents\/[a-f0-9]{16}$/.test(key)){
    const id=key.split('/')[1],{version,state,reason}=body
    if(!['investigating','resolved','dismissed','open'].includes(state)||!validText(reason)||reason.trim().length<3||reason.length>240||!Number.isInteger(version))deny(422,'Supply a case state and a decision reason.')
    const changes=DB.batch([stmt('UPDATE ai_cases SET state=?,version=version+1 WHERE id=? AND version=? AND state<>?',state,id,version,state),
     stmt("INSERT INTO ledger(tenant,actor,action,subject,at) SELECT 'local:fedex',?,?,?,? WHERE changes()=1",actor,'Technical case '+state,id+' · '+reason,Date.now())])
    if(!changes[0].meta.changes)deny(409,'State unchanged or outdated version')
    return reply({id,state,version:version+1})
   }
   if(method==='GET'&&key==='sources'){
    if(process.env.DDOPS_CATALYST==='1'&&!health.groq){
     try{health={...await companion.health(),checked:iso(Date.now())}}catch{}
    }
    return reply(sources())
   }
   if(method==='GET'&&key==='usage')return reply((await companion.health()).groq||{})
   if(method==='GET'&&key==='journeys')return reply(journeys.filter(x=>x.signal==='delivery'))
   if(method==='GET'&&/^journeys\/[a-f0-9]{64}$/.test(key))return reply(journeys.filter(x=>x.parcel_hash===key.split('/')[1]).reverse())
   const match=key.match(/^investigations\/([a-f0-9]{32})(?:\/(events|review|cancel|library))?$/)
   if(!match)deny(404,'Unknown investigation')
   const [,id,action]=match,row=lookup(id)
   if(!allowed(row,c))deny(404,'Investigation unavailable')
   const saved=one('SELECT * FROM chat_library WHERE actor=? AND run=?',actor,id)
   if(saved?.removed)deny(404,'Chat removed from this history.')
   if(method==='POST'&&action==='library'){
    const {op,value}=body
    if(row.kind!=='manual'||row.actor!==actor)deny(403,'Only your own chats can be changed.')
    if(saved?.locked&&op!=='unlock')deny(409,'Unlock this chat first.')
    const fields={pin:['pinned',1],unpin:['pinned',0],lock:['locked',1],unlock:['locked',0],rename:['title',value],move:['project',value],remove:['project',null],archive:['archived',1],restore:['archived',0],delete:['removed',1]}
    if(!Object.hasOwn(fields,op))deny(422,'Unknown action.')
    if(['rename','move'].includes(op)&&(!validText(value)||value.length>90))deny(422,'Use a short name with no secrets.')
    if(op==='delete'&&['running','queued','submitting','interrupted','awaiting_review'].includes(row.state))deny(409,'Finish or review this run before deleting the chat. You can archive it instead.')
    const [field,v]=fields[op]
    write('INSERT INTO chat_library(actor,run,'+field+') VALUES(?,?,?) ON CONFLICT(actor,run) DO UPDATE SET '+field+'=excluded.'+field,actor,id,v)
    return reply({saved:true})
   }
   if(method==='GET'&&!action){
    const report=await detail(row)
    if(report.state==='unavailable'&&env.ARCHIVE_READ){
     const copy=await env.ARCHIVE_READ(id).catch(()=>null)
     if(copy)Object.assign(report,copy,{digest:null})
    }else if(env.ARCHIVE_SAVE&&report.output?.report){
     await env.ARCHIVE_SAVE(id).catch(()=>console.warn('Report archive pending'))
    }
    if(env.ARCHIVE_READ&&!env.ACTIVE_SESSION())deny(403,'Session ended')
    return reply({...report,title:saved?.title})
   }
   if(method==='GET'&&action==='events'){
    const after=Number(request.headers.get('last-event-id')||0)
    if(!Number.isSafeInteger(after)||after<0)deny(422,'Invalid event cursor')
    return new Response(await companion.stream(id,after,request.signal),{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store'}})
   }
   if(method==='POST'&&action==='cancel'&&(actor===row.actor||role==='admin')){
    if(one('SELECT 1 FROM ai_votes WHERE run=?',id))deny(409,'A decision is already recorded')
    return reply(await companion.cancel(id))
   }
   if(method==='POST'&&action==='review'){
    const {version,digest:hash,choice,reason}=body
    if(!['approve','reject','send_back'].includes(choice)||!validText(reason)||reason.trim().length<3||reason.length>240)deny(422,'Provide a short reason without sensitive data.')
    if(row.version!==version||one('SELECT 1 FROM ai_votes WHERE run=?',id))deny(409,'Stale or closed proposal')
    const r=await detail(row)
    if(r.state!=='awaiting_review'||r.digest!==hash)deny(409,'No matching pending proposal')
    const previous=one('SELECT digest FROM ai_votes ORDER BY rowid DESC LIMIT 1')?.digest
    const [decision]=DB.batch([
     stmt('INSERT OR IGNORE INTO ai_votes VALUES(?,?,?,?,?,?,?,?)',id,version,hash,actor,choice,reason,Date.now(),previous||null),
     stmt('INSERT OR IGNORE INTO ai_review_sync(run) SELECT ? WHERE changes()=1',id)])
    if(!decision.meta.changes)deny(409,'Decision already recorded')
    await syncReview(id).catch(()=>{})
    return reply({executed:false,recorded:true},202)
   }
   deny(405,'Method unavailable')
  }catch(e){return reply({error:e.status&&e.status<500?e.message:'Investigation service unavailable'},e.status||503)}
 }
 return {registerReader(fn){pluginRead=fn},graph:system.graph,route,ingest,projection,syncReview,tool(name,count){lastTool={name,count,at:iso(Date.now())}},discovered(){discovery=iso(Date.now())},gap(){gapUntil=Date.now()+30000},
  backlog(){return all("SELECT body FROM ai_evidence e WHERE run=? AND signal='trace' AND json_extract(body,'$.category')!='none' AND NOT EXISTS(SELECT 1 FROM ai_attempts a WHERE a.trace=e.trace) ORDER BY seq LIMIT 30",run).map(parse)},
  start(env){enterprise=env.ACCOUNTS;system.graph.start();system.startMetrics(env);boot();worker=setInterval(refresh,5000).unref();refresh()},
  close(){system.close();stopped=true;clearInterval(worker);child?.kill()}}
}
