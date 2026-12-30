const json=(o,status=200)=>Response.json(o,{status})
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('')
async function readJSON(req,limit=96000){
 if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw new Problem(415,'Send JSON.')
 const reader=req.body?.getReader(),decoder=new TextDecoder()
 let text='',size=0
 if(!reader)throw new Problem(400,'Missing body.')
 for(;;){
  const {value,done}=await reader.read()
  if(done)break
  size+=value.length
  if(size>limit){await reader.cancel();throw new Problem(413,'Request exceeds the allowed size.')}
  text+=decoder.decode(value,{stream:true})
 }
 try{const obj=JSON.parse(text+decoder.decode());if(rec(obj))return obj}catch{}
 throw new Problem(400,'Expected a JSON object.')
}
const fields='id,external_id,title,service,priority,source,opened,updated,state,verdict,family,affected,version'
const roles={jury:['read'],viewer:['read'],operator:['read','create'],reviewer:['read','review'],admin:['read','review','create','manage'],collector:['ingest']}
async function api(request,env,local){
 const db=env.DB,url=new URL(request.url),path=url.pathname,method=request.method
 const stmt=(sql,...args)=>db.prepare(sql).bind(...args)
 const rows=async(...args)=>(await stmt(...args).all()).results
 const one=(...args)=>stmt(...args).first()
 const now=Date.now()
 if(path==='/healthz')return json({status:'ok'})
 if(path==='/readyz'){await one('SELECT id FROM cases LIMIT 1');return json({status:'ready'})}
 if(method==='GET'&&Object.hasOwn(art,path)){
  const image=path.endsWith('.webp')
  return new Response(image?Uint8Array.from(atob(art[path]),ch=>ch.charCodeAt(0)):art[path],{
   headers:{'Content-Type':image?'image/webp':'application/json; charset=utf-8'}
  })
 }
 const settingsPage=/^\/settings(?:\/(?:profile|security|sessions|privacy|activity|notifications|legal|administration|danger-zone))?\/?$/.test(path)
 const workspacePage=/^\/(?:access|dashboard|delivery-overview|chat|run-history|investigations(?:\/[a-f0-9]{32})?|monitoring|delivery-tracking|tracking-map|tasks|alerts|knowledge-graph|reports|agents|workflows|skills|plugins|connectors|memory|guardrails|models|usage|workspace-settings|integrations|admin\/(?:users|teams|roles|workspaces|audit))\/?$/.test(path)
 if(method==='GET'&&(workspacePage||settingsPage||['/','/style.css','/app.js'].includes(path))){
  const [data,mime]=workspacePage||settingsPage||path==='/'?[page.replace('/app.js"','/app.js?v='+DDOPS_WEB_BUILD+'"').replace('/style.css"','/style.css?v='+DDOPS_WEB_BUILD+'"'),'text/html']:path==='/style.css'?[css,'text/css']:[client,'text/javascript']
  return new Response(data,{headers:{'Content-Type':mime+'; charset=utf-8','X-DDopS-Client-SHA256':DDOPS_WEB_BUILD}})
 }
 if(!['GET','POST'].includes(method))throw new Problem(405,'Method not supported.')
 let identity=local
 if(['/api/replay','/api/feed','/api/tracking','/api/ops/scan','/api/ops/drill'].includes(path)||url.searchParams.has('drill'))throw new Problem(410,'Only production FedEx tracking is available.')
 const serviceKey=request.headers.get('X-FedEx-Service')
 const metrics=path==='/api/ops/metrics'&&method==='GET'
 const expected=metrics?env.FEDEX_METRICS_TOKEN:env.FX?.enabled?env.FEDEX_SERVICE_TOKEN:null
 if(serviceKey&&expected?.length>=32&&env.FEDEX_SCOPE&&env.FEDEX_SCOPE!==':unbound'&&
   ((path==='/api/ops/sync'&&method==='POST')||metrics)&&
   await digest(serviceKey)===await digest(expected)){
   identity={scope:env.FEDEX_SCOPE,actor:'poller',role:'admin'}
 }
 if(!identity&&!env.STANDALONE&&request.headers.get('oai-authenticated-user-id')){
  const uid=await digest(request.headers.get('oai-authenticated-user-id'))
  identity={scope:uid,actor:'owner-'+uid.slice(0,8),role:'admin'}
 }
 const incoming=path==='/api/ingest'&&method==='POST'
 if(incoming){
  const key=request.headers.get('X-DDOps-Key')
  if(!key||key.length>150)throw new Problem(401,'Collector key required.')
  const hit=await one('SELECT scope FROM keys WHERE digest=?',await digest(key))
  identity=hit?{scope:hit.scope,actor:'collector',role:'collector'}:null
 }
 if(!identity||!roles[identity.role])throw new Problem(401,'Sign in to continue.')
 const {scope,actor,role}=identity
 if(identity.guest){
  const readOnly=/^\/api\/(me|ops\/(overview|settings|events|sources|incidents(?:\/[a-f0-9]{32})?|investigations(?:\/logs|\/[a-f0-9]{32}(?:\/events)?)?|journeys|llm\/live)|observer\/(summary|trace\/[a-f0-9]{32}))$/
  const interactive=/^\/api\/ops\/(llm|investigations(?:\/[a-f0-9]{32}\/(library|cancel))?)$/
  if(!env.CATALYST||!env.ACTIVE_SESSION?.()||url.search||!(method==='GET'?readOnly.test(path):method==='POST'&&interactive.test(path)))throw new Problem(403,'Private invitation required.')
 }
 if(role==='jury'&&(method!=='GET'||path!=='/api/me'))throw new Problem(403,'Jury access is read-only.')
 function allow(action){if(!roles[role].includes(action))throw new Problem(403,'Insufficient permissions.')}
 if(method==='POST'&&path!=='/mcp'){
  if(!incoming&&(request.headers.get('X-DDOps')!=='console'||(request.headers.has('Origin')&&request.headers.get('Origin')!==url.origin&&!env.LOOPBACK)))throw new Problem(403,'Invalid request origin.')
  const bucket=scope+':'+role+':'+Math.floor(now/60000)
  const rate=await one('INSERT INTO limits(bucket,count,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count',bucket,now+120000)
  if(rate.count>120)throw new Problem(429,'Too many writes. Retry next minute.')
  if(rate.count===1)await stmt('DELETE FROM limits WHERE expires<?',now).run()
 }
 if(!incoming)allow('read')
 const drill=false,tenant=scope+':fedex'
 const context={env,scope,actor,role,guest:!!identity.guest,request,url,method,path,tenant,drill,db,stmt,rows,one,allow,now}
 if(/^\/api\/ops\/(investigations|incidents|journeys|sources|usage|llm)(\/|$)/.test(path)){
  if(!env.BRIDGE)throw new Problem(503,'Local investigation backend unavailable.')
  const large=path==='/api/ops/investigations'&&scope==='local'&&env.PRIVATE_READER&&env.INTERACTIVE&&['admin','reviewer'].includes(role)
  return env.BRIDGE(context,method==='POST'?await readJSON(request,large?5000000:96000):undefined)
 }
 if(path==='/api/observer/decision'&&method==='POST'){
  allow('manage')
  if(!env.REVIEW||!env.INTERACTIVE||!env.PRIVATE_READER||scope!=='local'||role!=='admin'||serviceKey||url.search)throw new Problem(403,'Local administrator required.')
  const {id,state}=await readJSON(request)
  if(typeof id!=='string'||!/^[a-f0-9]{24}$/.test(id)||!['Approved','Rejected','False alarm'].includes(state))throw new Problem(422,'Invalid decision.')
  if(!env.REVIEW(id,state,actor))throw new Problem(409,'Review already closed or unavailable.')
  return json({state})
 }
 if(path.startsWith('/api/observer/')){
  if(!env.OBSERVER){allow('manage');throw new Problem(503,'Disconnected')}
  return env.OBSERVER(context)
 }
 if(path==='/mcp'||path.startsWith('/api/ops/'))return operations(context)
 if(path==='/api/me'&&method==='GET'){
  const key=await one('SELECT created FROM keys WHERE scope=?',scope)
  return json({role,actor,account:!!identity.account,personalWorkspace:!!identity.account&&scope.startsWith('org-'),guest:!!identity.guest,actions:roles[role],stages,rules,collector:key?.created||null,local:!!local&&scope==='local'})
 }
 if(path==='/api/key'&&method==='POST'){
  allow('manage')
  const {action}=await readJSON(request)
  if(action==='revoke'){await stmt('DELETE FROM keys WHERE scope=?',scope).run();return json({revoked:true})}
  if(action!=='issue')throw new Problem(422,'Unknown key operation.')
  const key=crypto.randomUUID()+crypto.randomUUID()
  await stmt('INSERT INTO keys(digest,scope,created) VALUES(?,?,?) ON CONFLICT(scope) DO UPDATE SET digest=excluded.digest,created=excluded.created',await digest(key),scope,now).run()
  return json({key},201)
 }
 if(method==='GET'&&path==='/api/cases'){
  const cursor=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER)
  if(!Number.isSafeInteger(cursor))throw new Problem(400,'Invalid cursor.')
  const records=await rows('SELECT '+fields+',rowid as cursor FROM cases WHERE scope=? AND rowid<? ORDER BY rowid DESC LIMIT 101',scope,cursor)
  const more=records.length>100
  if(more)records.pop()
  return json({records,next:more?records.at(-1).cursor:null})
 }
 if(method==='GET'&&path==='/api/activity'){
  return json(await rows('SELECT h.*,c.title FROM history h JOIN cases c ON c.id=h.case_id WHERE c.scope=? ORDER BY seq DESC LIMIT 100',scope))
 }
 if(method==='GET'&&path==='/api/events'){
  const last=async()=>Number((await one('SELECT max(seq) AS seq FROM history JOIN cases ON cases.id=history.case_id WHERE cases.scope=?',scope)).seq||0)
  const enc=new TextEncoder()
  let cancelled=false
  return new Response(new ReadableStream({
   async start(controller){
    let prev=-1
    try{for(let i=0;i<9&&!cancelled&&!request.signal.aborted;i++){
     const n=await last()
     if(cancelled)break
     controller.enqueue(enc.encode(n===prev?': keepalive\n\n':'id: '+n+'\ndata: '+n+'\n\n'))
     prev=n
     if(i!==8)await new Promise(resolve=>setTimeout(resolve,2500))
    }}finally{if(!cancelled)controller.close()}
   },cancel(){cancelled=true}
  }),{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform'}})
 }
 if(method==='POST'&&(incoming||path==='/api/cases')){
  allow(incoming?'ingest':'create')
  const input=await readJSON(request)
  const source=incoming?'Collector':'Import'
  const b=validate(input,now)
  const hash=await digest(JSON.stringify(b))
  const previous=async()=>{
   const old=await one('SELECT id,digest FROM cases WHERE scope=? AND source=? AND external_id=?',scope,source,b.external_id)
   if(!old)return null
   if(hash!==old.digest)throw new Problem(409,'This external_id already has different evidence.')
   return json({id:old.id,duplicate:true})
  }
  const existing=await previous()
  if(existing)return existing
  const id='INC-'+crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase()
  const analysis=investigate(b)
  try{
   await db.batch([
    stmt('INSERT INTO cases(id,scope,external_id,digest,title,service,priority,source,opened,updated,state,verdict,family,affected,signature,body,analysis) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
     id,scope,b.external_id,hash,b.title,b.service,b.priority,source,b.at,now,'In review',analysis.verdict,analysis.family,analysis.affected,JSON.stringify(features(b)),JSON.stringify(b),JSON.stringify(analysis)),
    stmt('INSERT INTO history(case_id,actor,action,note,at,revision) VALUES(?,?,?,?,?,1)',id,actor,'Investigated',source+' · '+analysis.verdict,now)
   ])
  }catch(err){const result=await previous();if(result)return result;throw err}
  {
   try{await autoCase(context,{id,...analysis,title:b.title,service:b.service,observations:b.evidence.filter(e=>e.kind==='analysis').map(e=>e.detail),refs:b.evidence.filter(r=>r.kind==='journey'&&r.status!=='ok').map(r=>r.shipment)})}
   catch{console.error('Automatic analysis unavailable. Evidence preserved.')}
  }
  return json({id,duplicate:false},201)
 }
 const match=path.match(/^\/api\/cases\/(INC-[A-F0-9]{12})(\/review|\/report)?$/)
 if(!match)throw new Problem(404,'Endpoint not found.')
 const [,id,op]=match
 const item=await one('SELECT '+fields+',body,analysis,digest FROM cases WHERE scope=? AND id=?',scope,id)
 if(!item)throw new Problem(404,'Incident not found.')
 if(method==='POST'&&op==='/review'){
  allow('review')
  const {state,note,version}=await readJSON(request)
  if(item.version!==version)throw new Problem(409,'Review changed. Refresh the incident.')
  if(!(item.state==='In review'?['Approved','Dismissed']:['In review']).includes(state)||typeof note!=='string'||note.trim().length<4||note.length>700)
   throw new Problem(422,'Choose a valid transition and enter a 4–700 character reason.')
  try{
   const results=await db.batch([
    stmt('UPDATE cases SET state=?,updated=?,version=version+1 WHERE id=? AND scope=? AND version=?',state,now,id,scope,version),
    stmt('INSERT INTO history(case_id,actor,action,note,at,revision) VALUES(?,?,?,?,?,?)',id,actor,state,note.trim(),now,version+1)
   ])
   if(!results[0].meta.changes)throw new Problem(409,'Concurrent update.')
  }catch(e){if(/unique/i.test(e.message))throw new Problem(409,'Concurrent review. Refresh.');throw e}
  return json({state,version:version+1})
 }
 if(method!=='GET'||op==='/review')throw new Problem(405,'Method not supported.')
 item.body=JSON.parse(item.body);item.analysis=JSON.parse(item.analysis)
 item.history=await rows('SELECT actor,action,note,at,revision FROM history WHERE case_id=? ORDER BY revision DESC',id)
 const prior=await rows("SELECT id,title,opened,family,signature FROM cases WHERE scope=? AND service=? AND state='Approved' AND id<>? AND (source='Replay')=(?='Replay') ORDER BY updated DESC LIMIT 100",scope,item.service,id,item.source)
 item.related=nearest(item.body,prior)
 if(op==='/report')return new Response(JSON.stringify(item,null,2),{headers:{'Content-Disposition':'attachment; filename="'+id+'.json"','Content-Type':'application/json'}})
 return json(item)
}
async function serve(req,env,local){
 let res
 const trace=env.MONITOR?.traceId()||crypto.randomUUID()
 try{res=await api(req,env,local)}catch(e){
  if(!(e instanceof Problem))console.error(JSON.stringify({trace,error:'internal',operation:'request'}))
  res=json({error:e instanceof Problem?e.message:'Request failed',trace},e instanceof Problem?e.status:500)
 }
 res.headers.set('X-Request-Id',trace)
 res.headers.set('X-Content-Type-Options','nosniff')
 res.headers.set('Referrer-Policy','no-referrer')
 res.headers.set('Cache-Control','no-store, no-transform')
 res.headers.set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob: https://tile.openstreetmap.org; font-src 'self' data:; base-uri 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'")
 return res
}
