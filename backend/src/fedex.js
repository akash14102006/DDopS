// All upstream operations are server-side. The bundled contract has no examples.
function conforms(schema,value,depth=0){
 if(!schema||depth>64)return false
 const ok=(s,x)=>conforms(s,x,depth+1)
 if(schema.ref)return ok(contract.definitions[schema.ref],value)
 if(schema.allOf&&!schema.allOf.every(s=>ok(s,value)))return false
 if(schema.oneOf&&schema.oneOf.filter(s=>ok(s,value)).length!==1)return false
 if(schema.enum&&!schema.enum.includes(value))return false
 switch(schema.type){
  case 'object':
   return rec(value)&&(schema.required||[]).every(k=>Object.hasOwn(value,k))&&
    Object.entries(schema.properties||{}).every(([k,s])=>!Object.hasOwn(value,k)||ok(s,value[k]))
  case 'array':return Array.isArray(value)&&value.every(v=>ok(schema.items,v))
  case 'integer':return Number.isSafeInteger(value)&&(schema.format!=='int32'||(value>=-2147483648&&value<=2147483647))
  case 'number':return Number.isFinite(value)
  case 'string':case 'boolean':return typeof value===schema.type
  default:return !Object.keys(schema).length||!!(schema.allOf||schema.oneOf)
 }
}
const fedexRules={
 'NOT.AUTHORIZED.ERROR':'authentication','FORBIDDEN.ERROR':'permission','NOT.FOUND.ERROR':'resource',
 'INTERNAL.SERVER.ERROR':'server','SERVICE.UNAVAILABLE.ERROR':'unavailable',
 'TRACKING.DATA.NOTFOUND':'no_data','TRACKING.REFERENCETYPE.INVALID':'input','TRACKING.TCN.NOTFOUND':'no_data',
 'TRACKING.TRACKINGNUMBER.EMPTY':'input','TRACKING.TRACKINGNUMBER.NOTFOUND':'no_data'
}
const remedies={
 authentication:'Check the production client credentials and OAuth grant.',
 permission:'Confirm that Basic Integrated Visibility is enabled. Check for a temporary authorization block.',
 resource:'Verify the production route and the project entitlement.',
 input:'Confirm the authorized tracking number and request format.',
 no_data:'FedEx has no matching information. Verify the number and check again later.',
 server:'FedEx reported an internal error. Retry after the backoff period.',
 unavailable:'The service is unavailable. Wait for the next authorized attempt.',
 throttle:'Respect the rate limit and retry window.',
 quota:'Pause until the next UTC quota window or a later provider deadline.',
 network:'Check outbound HTTPS connectivity to FedEx.',
 timeout:'The upstream request timed out. Check latency and retry later.',
 schema:'The response did not meet the contract. Review the integration before relying on these results.',
 ambiguous:'FedEx returned multiple records. Confirm the shipment identity before using it.',
 correlation:'The response identifiers did not match the request. No shipment was inferred.',
 invalid_request:'The generated request failed contract validation.',
 unknown:'Unrecognized provider issue. Review the failed operation and its transaction ID.'
}
function classify(code,status=0){
 if(status===429)return 'throttle'
 return Object.hasOwn(fedexRules,code)?fedexRules[code]:({400:'input',401:'authentication',403:'permission',404:'resource',408:'timeout',422:'input',500:'server',502:'unavailable',503:'unavailable',504:'timeout'})[status]||(status>=500?'server':'unknown')
}
const failure=(kind,more={})=>Object.assign(new Error(kind),{kind,...more})
const cleanId=v=>typeof v==='string'&&/^[a-zA-Z0-9._:-]{1,100}$/.test(v)?v:null
const knownCode=v=>Object.hasOwn(fedexRules,v)?v:null
const dayEnd=t=>(Math.floor(t/86400000)+1)*86400000
function fedexConfig(env,scope){
 const missing=['FEDEX_CLIENT_ID','FEDEX_CLIENT_SECRET','FEDEX_TRACKING_NUMBERS'].filter(k=>!env[k]?.trim())
 const owner=env.FEDEX_SCOPE?.trim()||(env.STANDALONE?'local':'')
 const numbers=[...new Set((env.FEDEX_TRACKING_NUMBERS||'').trim().split(/[,\s]+/).filter(Boolean))]
 if(!owner||owner!==scope)missing.push('FEDEX_SCOPE')
 const interval=Number(env.FEDEX_POLL_SECONDS||900),limit=Number(env.FEDEX_DAILY_LIMIT||1000)
 const invalid=numbers.length>300||!numbers.length||numbers.some(n=>!/^\d{8,34}$/.test(n))||
  !Number.isSafeInteger(interval)||interval<900||interval>86400||!Number.isSafeInteger(limit)||limit<1||limit>10000
 return {numbers,missing,ready:!missing.length&&!invalid,invalid,interval:interval*1000,limit}
}
const tokenCache=new Map()
async function reserve(c,limit){
 const now=Date.now(),until=dayEnd(now)
 const r=await c.one('INSERT INTO limits(bucket,count,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 WHERE count<? RETURNING count','fedex-day-'+until,until,limit)
 if(!r)throw failure('quota',{until})
}
async function responseJSON(r){
 const reader=r.body?.getReader()
 if(!reader)return null
 const decoder=new TextDecoder()
 let data='',bytes=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   if((bytes+=value.length)>8000000){await reader.cancel();throw failure('schema')}
   data+=decoder.decode(value,{stream:true})
  }
  return JSON.parse(data+decoder.decode())
 }catch(e){if(e instanceof SyntaxError)return null;throw e}
}
function retryAfter(value,t){
 if(!value)return 0
 const next=/^\d+$/.test(value)?t+Number(value)*1000:Date.parse(value)
 return Number.isSafeInteger(next)&&next>t?next:0
}
function transportError(r,data,operation){
 const status=r.status,now=Date.now()
 const errors=Array.isArray(data?.errors)?data.errors:[]
 const codes=[...new Set(errors.map(x=>knownCode(x?.code)).filter(Boolean))]
 const unknown=errors.filter(e=>!knownCode(e?.code)).map(e=>cleanId(e?.code)).filter(Boolean).sort().join('|')
 const schema=operation==='track'&&contract.responses[status]
 const invalid=!!schema&&(!conforms(schema,data)||!errors.length||errors.some(x=>!x?.code))
 let kind=operation==='oauth'&&[400,401].includes(status)?'authentication':classify(codes[0],status)
 if(status===429&&errors.some(x=>/daily|quota/i.test(x?.message)))kind='quota'
 const until=Math.max(retryAfter(r.headers.get('retry-after'),now),kind==='quota'?dayEnd(now):kind==='throttle'?now+60000:status===403?now+600000:0)
 return failure(kind,{status,codes,invalid,until,unknown})
}
async function upstream(job,operation,body,headers){
 const auth=operation==='oauth'
 for(let attempt=0;attempt<3;attempt++){
  job.signal.throwIfAborted()
  await reserve(job.c,job.cfg.limit)
  job.signal.throwIfAborted()
  const span={operation,start:Date.now(),spanId:ident().replaceAll('-','').slice(0,16),status:0,attempt:attempt+1}
  const transaction=ident()
  job.spans.push(span)
  try{
   if(!auth){
    span.customerTransaction=transaction
    headers['x-customer-transaction-id']=transaction
    if(!contract.headers.every(h=>(!h.required&&headers[h.name]===undefined)||conforms(h.schema,headers[h.name])))throw failure('invalid_request')
   }
   job.signal.throwIfAborted()
   job.c.env.FX.count()
   const r=await observedFetch(job.c.env,'fedex.'+operation,auth?'https://apis.fedex.com/oauth/token':contract.endpoint,{
    method:'POST',headers,body,redirect:'error',signal:AbortSignal.any([job.signal,AbortSignal.timeout(10000)])})
   span.status=r.status
   const data=await responseJSON(r)
   span.transaction=cleanId(data?.transactionId)
   if(r.status!==200)throw transportError(r,data,operation)
   if(auth){
    if(!rec(data)||!/^bearer$/i.test(data.token_type)||typeof data.access_token!=='string'||!/^\S{1,8192}$/.test(data.access_token)||
      !Number.isSafeInteger(data.expires_in)||data.expires_in<=0)throw failure('schema')
   }else{
    if(!conforms(contract.responses[200],data)||!cleanId(data.transactionId)||!rec(data.output))throw failure('schema')
    if(data.customerTransactionId!==undefined&&data.customerTransactionId!==transaction)throw failure('correlation')
   }
   span.end=Date.now()
   return data
  }catch(e){
   job.signal.throwIfAborted()
   const err=e.kind?e:failure(['AbortError','TimeoutError'].includes(e.name)?'timeout':'network')
   span.end=Date.now();span.error=err.kind;span.invalid=!!err.invalid
   if(attempt===2||!['server','unavailable','timeout','network'].includes(err.kind)||err.until>Date.now())throw err
   await new Promise(r=>setTimeout(r,(auth?1250:500)*2**attempt+Math.random()*300))
  }
 }
}
async function access(job,renew){
 job.signal.throwIfAborted()
 const {FEDEX_CLIENT_ID:client_id,FEDEX_CLIENT_SECRET:client_secret}=job.cfg.credentials
 const id=await digest(JSON.stringify([client_id,client_secret]))
 if(renew)tokenCache.delete(id)
 const entry=tokenCache.get(id)
 if(entry&&entry.until>Date.now())return entry.value
 const body=new URLSearchParams({grant_type:'client_credentials',client_id,client_secret})
 const start=Date.now()
 const data=await upstream(job,'oauth',body,{'content-type':'application/x-www-form-urlencoded',accept:'application/json'})
 job.signal.throwIfAborted()
 tokenCache.clear()
 tokenCache.set(id,{value:data.access_token,until:start+1000*(Math.min(3600,data.expires_in)-90)})
 return data.access_token
}
async function track(job,numbers){
 const input={includeDetailedScans:true,trackingInfo:numbers.map(trackingNumber=>({trackingNumberInfo:{trackingNumber}}))}
 if(!conforms(contract.request,input)||!numbers.length||numbers.length>30||!numbers.every(n=>job.cfg.numbers.includes(n)))throw failure('invalid_request')
 for(let i=0;i<2;i++){
  const token=await access(job,i===1)
  try{
   const data=await upstream(job,'track',JSON.stringify(input),{'content-type':'application/json','x-locale':'en_US',authorization:'Bearer '+token,accept:'application/json'})
   const rows=data.output.completeTrackResults||[]
   if(rows.some(r=>!numbers.includes(r.trackingNumber)))throw failure('correlation')
   return data.output
  }catch(e){
   if(i||e.status!==401||e.until>Date.now())throw e
   await new Promise(r=>setTimeout(r,1200))
  }
 }
}

function fedTime(value){
 // An offset-free date cannot identify an instant. Never substitute the server clock.
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(value))return null
 const t=Date.parse(value)
 return Number.isFinite(t)?t:null
}
function safeField(x){
 return typeof x==='string'&&!/[<>\x00-\x1f]/.test(x)?mask(x).slice(0,100):''
}
function fedStatus(d){
 const code=d.derivedCode||d.code
 if(code==='DL'||d.code==='DL')return 'Delivered'
 if(['DE','SE','CD','DD','DY','CA','RS','RP'].includes(code)||['DE','SE','CD'].includes(d.code))return 'Exception'
 if(d.delayDetail?.status==='DELAYED')return 'Delayed'
 if(['OC','IN'].includes(code))return 'Scheduled'
 if(['IT','PU','DP','AR','OD','FD','AF','LO','OF','TR'].includes(code))return 'On the way'
 return 'Other'
}
function normalized(output,number,reference,now){
 const matches=(output.completeTrackResults||[]).filter(x=>x.trackingNumber===number)
 if(!matches.length){
  const alert=output.alerts?.find(x=>x.code)
  throw failure(alert?classify(alert.code):'schema',{unknown:cleanId(alert?.code),codes:[knownCode(alert?.code)].filter(Boolean)})
 }
 const items=matches[0].trackResults
 if(!items?.length)throw failure('schema')
 if(matches.length!==1||items.length!==1)throw failure('ambiguous')
 const row=items[0]
 if(row.error)throw failure(classify(row.error.code),{unknown:cleanId(row.error.code),codes:[knownCode(row.error.code)].filter(Boolean)})
 if(row.trackingNumberInfo?.trackingNumber!==number)throw failure('correlation')
 const d=row.latestStatusDetail
 if(!d||!cleanId(d.derivedCode||d.code))throw failure('schema')
 const status=fedStatus(d)
 const location=a=>[a?.city,a?.stateOrProvinceCode,a?.countryCode].map(safeField).filter(Boolean).join(', ')
 const scans=(row.scanEvents||[]).map(e=>({
  status:safeField(e.derivedStatus||e.eventDescription||e.eventType),area:location(e.scanLocation),
  seen:fedTime(e.date),stamp:safeField(e.date),note:safeField(e.exceptionDescription)
 })).sort((a,b)=>(b.seen||0)-(a.seen||0))
 const time=type=>fedTime(row.dateAndTimes?.find(e=>e.type===type)?.dateTime)
 const seen=scans.find(e=>e.seen)?.seen||null
 if(seen>now+60000)throw failure('schema')
 return {reference,suffix:number.slice(-4),status,detail:safeField(d.statusByLocale||d.description||d.derivedCode||d.code),
  area:location(d.scanLocation)||scans[0]?.area||'',route:safeField(row.serviceDetail?.description||row.serviceDetail?.type),
  lat:null,lon:null,due:time('ESTIMATED_DELIVERY'),deliveredAt:time('ACTUAL_DELIVERY'),
  seen,synced:now,scans:scans.slice(0,100)}
}
async function fedState(c){
 const fx=c.env.FX
 if(c.env.FEDEX_ENABLED!=='true'||!fx?.enabled||c.scope!==c.env.FEDEX_SCOPE)
  return {cfg:{ready:false,disabled:true,missing:[],invalid:false},items:[],meta:{}}
 const cfg=fx.config,s=storage(c)
 if(!cfg.ready)return {cfg,items:[],meta:{}}
 const ids=await Promise.all(cfg.numbers.map(async number=>'FX-'+(await digest(JSON.stringify([c.scope,cfg.credentials.FEDEX_CLIENT_ID,number]))).slice(0,18)))
 const stored=await c.rows("SELECT id,body FROM ops WHERE tenant=? AND kind='fx' AND id IN (SELECT value FROM json_each(?))",c.tenant,JSON.stringify(ids))
 const current=new Map(stored.map(row=>[row.id,JSON.parse(row.body)]))
 const meta=await s.get('fxState','sync')||{}
 return {cfg,meta,items:ids.map((id,index)=>({id,number:cfg.numbers[index],row:current.get(id)||{}}))}
}
async function fedView(c){
 const {cfg,items,meta}=await fedState(c)
 const parcels=[],stats={total:0,delivered:0,moving:0,attention:0,last:null},regions=new Map()
 let stale=0,unsynced=0,last=null
 for(const {row} of items){
  if(!row.record){unsynced++;continue}
  const {scans,...p}=row.record
  const completed=p.status==='Delivered'
  p.stale=!completed&&(!!row.issue||Date.now()-p.synced>cfg.interval*2)
  if(p.stale)stale++
  last=Math.max(last||0,p.synced)
  stats.total++
  if(completed)stats.delivered++
  if(late(p))stats.attention++
  if(p.status==='On the way')stats.moving++
  if(p.seen)stats.last=Math.max(stats.last||0,p.seen)
  if(p.area){
   const a=regions.get(p.area)||{area:p.area,total:0,delivered:0,attention:0}
   a.total++;a.delivered+=Number(completed);a.attention+=Number(late(p));regions.set(p.area,a)
  }
  parcels.push(p)
 }
 const active=items.length-stats.delivered
 const state=cfg.disabled?'disabled':!cfg.ready||!last?'unavailable':!active?'complete':stale||unsynced?'stale':'synced'
 const own=c.scope===c.env.FEDEX_SCOPE
 const fedex={state,enabled:!cfg.disabled,requires:own&&!!c.env.FX?.requires,checking:own&&!!c.env.FX?.checking,last,stale,unsynced,active,attempt:meta.at||null,next:meta.next||null,configured:cfg.ready,
  missing:cfg.missing,invalid:cfg.invalid&&!cfg.missing.length,interval:cfg.ready?cfg.interval:null,
  scope:c.role==='admin'?c.scope:undefined}
 parcels.sort((a,b)=>Number(late(b))-Number(late(a))||b.seen-a.seen)
 return {stats,parcels,regions:[...regions.values()].sort((a,b)=>b.total-a.total),fedex}
}
async function checkpoint(c,job){
 const s=storage(c),now=Date.now(),writes=[],errors=new Map()
 for(const item of job.batch){
  const {row,number,id}=item
  let err=job.error,record=row.record
  if(!err)try{
   const current=normalized(job.output,number,id,now)
   if(record?.seen&&current.seen&&current.seen<record.seen)throw failure('correlation')
   record=current
  }catch(e){err=e.kind?e:failure('schema')}
  if(err){
   const codes=err.codes?.length?err.codes:[null]
   for(const code of codes){
    const kind=['quota','throttle'].includes(err.kind)?err.kind:code?classify(code):err.kind
    const signature=!code&&err.unknown?await digest(err.unknown):null
    const key=kind+'-'+(code||signature||'')
    if(!errors.has(key))errors.set(key,{kind,code,signature,count:0})
    errors.get(key).count++
   }
  }
  const next=Math.max(now+job.cfg.interval,err?.until||0)
  writes.push(s.save('fx',id,{record,issue:err?.kind||null,next}))
 }
 const span=job.spans.at(-1)
 if(errors.size&&span&&!span.error)span.error=[...errors.values()][0].kind
 const delay=job.error?job.cfg.interval:60000
 const next=Math.max(now+delay,job.error?.until||0)
 const meta={at:now,next,trace:job.trace}
 writes.push(s.save('fxState','sync',meta),s.audit('FedEx synchronization',errors.size?'Review connection issues':'FedEx response validated'))
 job.signal.throwIfAborted()
 await c.db.batch(writes)
 for(const err of errors.values())await recordIssue(job,err)
 return {state:errors.size?'issues':'checked',traceId:job.trace,next}
}
async function tick(c){
 const {cfg,meta,items}=await fedState(c)
 if(cfg.disabled)return {state:'unavailable',disabled:true,error:'FedEx disabled'}
 if(!cfg.ready)return {state:'unavailable',missing:cfg.missing,error:'Live FedEx connection unavailable'}
 const batch=items.filter(x=>x.row.record?.status!=='Delivered'&&!(x.row.next>Date.now()))
  .sort((a,b)=>(a.row.next||0)-(b.row.next||0)).slice(0,30)
 if(!batch.length||meta.next>Date.now())return {state:'idle'}
 const now=Date.now(),lock='fedex-sync',until=now+180000
 const lease=await c.one('INSERT INTO limits(bucket,count,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET expires=excluded.expires WHERE expires<=? RETURNING expires',lock,until,now)
 if(!lease)return {state:'busy'}
 if(!c.env.FX.enabled||cfg!==c.env.FX.config){await c.stmt('DELETE FROM limits WHERE bucket=? AND expires=?',lock,until).run();return {state:'idle'}}
 const job={c,cfg,batch,signal:c.env.FX.controller.signal,spans:[],trace:c.env.MONITOR?.traceId()||ident().replaceAll('-',''),start:now}
 try{
  const fresh=await storage(c).get('fxState','sync')
  if(fresh?.next>Date.now()||fresh?.trace!==meta.trace)return {state:'idle'}
  try{job.output=await track(job,batch.map(b=>b.number))}
  catch(e){job.error=e.kind?e:failure('schema')}
  if(job.signal.aborted)return {state:'idle'}
  const out=await checkpoint(c,job)
  await measure(c,'sync',out.state,Date.now()-now)
  await emitTelemetry(job)
  return out
 }finally{
  await c.stmt('DELETE FROM limits WHERE bucket=? AND expires=?',lock,until).run()
 }
}

// The master permission and interactive switch are independent. Never persist an enabled session.
async function toggleFedex(c,input){
 c.allow('manage')
 const {env,scope,request}=c,fx=env.FX,s=storage(c)
 if(!env.INTERACTIVE||!fx||scope!==env.FEDEX_SCOPE||request.headers.has('X-FedEx-Service')||
    request.headers.get('origin')!==c.url.origin)throw new Problem(403,'Use the signed-in admin dashboard.')
 if(typeof input.enabled!=='boolean'||Object.keys(input).length!==1)throw new Problem(422,'Expected one switch value.')
 const audit=subject=>s.audit('FedEx integration',subject).run()
 if(!input.enabled){
  fx.stop();fx.requires=false
  await audit('Disabled')
  return json({enabled:false})
 }
 if(fx.enabled||fx.checking)throw new Problem(409,'Already enabled or checking.')
 if(env.FEDEX_ENABLED!=='true'){
  await audit('Enable denied by server configuration')
  throw new Problem(409,'Disabled by server configuration. Set FEDEX_ENABLED=true and restart before requesting activation.')
 }
 const credentials=fx.credentials()
 const cfg={...fedexConfig({...env,...credentials},scope),credentials}
 if(!cfg.ready){
  fx.requires=true
  await audit('Requires credentials or authorized configuration')
  throw new Problem(409,'Requires credentials and an authorized tracking list.')
 }
 if(Date.now()<(fx.retryAt||0))throw new Problem(429,'Wait for the next verification window.')
 fx.checking=true
 fx.clearToken=()=>tokenCache.clear()
 const controller=fx.controller=new AbortController()
 const signal=AbortSignal.any([controller.signal,request.signal,AbortSignal.timeout(120000)])
 try{
  await audit('Production verification requested')
  const job={c,cfg,signal,spans:[]}
  const verify=async()=>{
   for(let i=0;i<cfg.numbers.length;i+=30){
    const numbers=cfg.numbers.slice(i,i+30)
    const output=await track(job,numbers)
    for(const number of numbers)normalized(output,number,null,Date.now())
   }
  }
  if(env.MONITOR)await env.MONITOR.worker('fedex.verify',verify)
  else await verify()
  signal.throwIfAborted()
  await audit('Production configuration verified')
  signal.throwIfAborted()
  fx.config=cfg;fx.requires=false;fx.start()
  await audit('Enabled')
  return json({enabled:fx.enabled})
 }catch(e){
  const cancelled=controller.signal.aborted
  fx.stop()
  if(!cancelled){
   fx.requires=true
   fx.retryAt=Math.max(Date.now()+60000,e.until||0)
  }
  await audit(cancelled?'Verification cancelled':'Verification failed')
  throw new Problem(409,cancelled?'Verification cancelled.':'Could not verify production access. FedEx remains disabled.')
 }finally{fx.checking=false}
}
