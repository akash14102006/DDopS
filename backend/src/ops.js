const safeText=(s,n=100)=>typeof s==='string'&&s.trim().length>0&&s.length<=n&&!/[\x00-\x08\x0b-\x1f<>]/.test(s)
const configuration={input:true,output:true,topic:true,privacy:true,behaviour:true,injection:true,short:true,graph:true,cache:true,semantic:true,hyde:false,reason:'qwen3:8b',simple:'qwen3:1.7b',math:'deepseek-r1:8b',vision:'qwen2.5vl:7b',rpm:15,tpm:16000,ttl:120}
const skills=[
 {id:'brief',kind:'skill',name:'Shift handover',text:'Summarize delivery progress, late stops and unresolved alerts. Highlight the next decision for dispatch.',action:'brief',enabled:true},
 {id:'delay',kind:'skill',name:'Investigate a delay',text:'Compare the latest delayed deliveries with recent incident evidence. Separate a missed scan from a physical delay.',action:'diagnose',enabled:true},
 {id:'security',kind:'skill',name:'Security posture',text:'Check collector access, data protections, authentication and transport configuration.',action:'security',enabled:true},
 {id:'followup',kind:'skill',name:'Assign follow-up',text:'Create a dispatch follow-up task for the selected exception.',action:'task',enabled:true}
]
const integrations=['Grafana','GitHub','Database','GCP Observability','AWS','Azure','Oracle Cloud','Airflow','Kubernetes','Terraform','Datadog','Dynatrace','PagerDuty','incident.io','GitLab','Slack','Microsoft Teams','Confluence','Codex','Claude Code','Cursor','Splunk','Sentry','Custom']
const ident=()=>crypto.randomUUID()
function storage(c){
 const {tenant,stmt,rows,one,actor}=c
 const list=async(kind,limit=100)=> (await rows('SELECT id,body,changed FROM ops WHERE tenant=? AND kind=? ORDER BY changed DESC,rowid DESC LIMIT ?',tenant,kind,limit)).map(r=>({...JSON.parse(r.body),id:r.id,changed:r.changed}))
 const get=async(kind,id)=>{const r=await one('SELECT body FROM ops WHERE tenant=? AND kind=? AND id=?',tenant,kind,id);return r?JSON.parse(r.body):null}
 const save=(kind,id,body)=>stmt('INSERT INTO ops(tenant,kind,id,body,changed) VALUES(?,?,?,?,?) ON CONFLICT(tenant,kind,id) DO UPDATE SET body=excluded.body,changed=excluded.changed',tenant,kind,id,JSON.stringify(body),Date.now())
 const audit=(action,subject)=>stmt('INSERT INTO ledger(tenant,actor,action,subject,at) VALUES(?,?,?,?,?)',tenant,actor,action,subject,Date.now())
 const config=async()=>({...configuration,...await get('config','main')})
 const library=async()=>{const own=await list('library',500);return [...own,...skills.filter(s=>!own.some(x=>x.id===s.id))].filter(x=>!x.deleted)}
 return {list,get,save,audit,config,library}
}
const late=p=>['Delayed','Exception'].includes(p.status)
async function overview(c){
 const store=storage(c),data=await fedView(c)
 const alerts=await c.rows("SELECT id,title,service,opened,verdict,family,state,affected,source FROM cases WHERE scope=? AND source IN ('Collector','Import') ORDER BY updated DESC LIMIT 50",c.scope)
 const tasks=await store.list('task',1000),runs=await store.list('run',30)
 const issues=data.fedex.enabled?await store.list('fxIssue',100):[]
 return {...data,alerts,tasks,runs,issues}
}
async function autoCase(c,alert){
 if(alert.verdict==='Likely noise')return
 return runGraph(c,{question:'Investigate delivery disruption and prepare an action for dispatch',action:'diagnose',alert,automatic:true})
}
async function operations(c){
 const {url,path,method,allow,tenant,actor,now,db,stmt,rows,one,env}=c
 const s=storage(c),get=method==='GET'
 if(path==='/mcp')return hostedMCP(c)
 const key=path.split('/').at(-1)
 if(get){
  if(key==='overview'){
   const started=Date.now(),view=await overview(c)
   await observeRequest(c,'overview','ok',started)
   return json(view)
  }
  if(key==='settings'){
   const settings=await s.config(),lib=await s.library()
   const models=!!env.FEDEX_LOCAL_RCA&&env.FEDEX_LOCAL_RCA==='true'&&!!env.AI_BASE_URL&&!!env.STANDALONE
   const connectors=integrations.map(name=>({name,configured:!!binding(env,name)}))
   const recent=await s.list('run',100)
   const collector=await one('SELECT created FROM keys WHERE scope=?',c.scope)
   const metrics=await one("SELECT COUNT(*) n,AVG(json_extract(body,'$.elapsed')) ms,SUM(json_extract(body,'$.tokens')) tokens,SUM(json_extract(body,'$.reduced')) reduced,SUM(CASE WHEN json_extract(body,'$.rating')=1 THEN 1 ELSE 0 END) correct, COUNT(json_extract(body,'$.rating')) rated FROM ops WHERE tenant=? AND kind='run'",tenant)
   if(c.guest)return json({settings,lib,models:false,connectors:[],metrics:{},collector:false,log:[],recent:[]})
   return json({settings,lib,models,connectors,metrics,collector:!!collector,log:await rows('SELECT * FROM ledger WHERE tenant=? ORDER BY seq DESC LIMIT 50',tenant),recent})
  }
  if(key==='events'){
   const encoder=new TextEncoder()
   let cancel=false
   return new Response(new ReadableStream({async start(ctrl){
    let last=''
    // A comment flushes the reverse proxy buffer without creating an event.
    if(c.env.CATALYST)ctrl.enqueue(encoder.encode(':'+ ' '.repeat(8192)+'\n\n'))
    try{for(let n=0;n<10&&!cancel&&!c.request.signal.aborted;n++){
     const v=await one('SELECT (SELECT max(seq) FROM ledger WHERE tenant=?) AS l,(SELECT max(seq) FROM history JOIN cases ON cases.id=history.case_id WHERE cases.scope=?) AS h',tenant,c.scope)
     if(cancel)return
     const id=String(v.l||0)+'-'+String(v.h||0)+'-'+Math.floor(Date.now()/60000)
     ctrl.enqueue(encoder.encode(last===id?': heartbeat\n\n':'data: '+id+'\n\n'));last=id
     if(n<9)await new Promise(r=>setTimeout(r,2500))
    }}finally{if(!cancel)ctrl.close()}
   },cancel(){cancel=true}}),{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'}})
  }
  if(key==='timeline'){
   const {items}=await fedState(c)
   return json(items.find(x=>x.id===url.searchParams.get('ref'))?.row.record?.scans||[])
  }
  if(key==='metrics'){allow('manage');return prometheus(c)}
  throw new Problem(404,'Page not found.')
 }
 const input=await readJSON(c.request)
 if(path==='/api/ops/fedex')return toggleFedex(c,input)
 if(key==='sync'){
  allow('create')
  if(Object.keys(input).length)throw new Problem(422,'Tracking is limited to the backend authorization list.')
  const started=Date.now()
  const result=await tick(c)
  await observeRequest(c,'poll',result.state,started)
  return json(result,result.state==='unavailable'?503:200)
 }
 if(key==='resolve'){
  allow('review')
  assertInput(typeof input.id==='string'&&/^[a-f0-9]{64}$/.test(input.id),'Select an API issue.')
  const issue=await s.get('fxIssue',input.id)
  assertInput(issue&&safeText(input.advice,300)&&!sensitive.test(input.advice),'Use a redacted resolution of up to 300 characters.')
  const review={advice:input.advice.trim(),at:now,actor}
  await db.batch([s.save('fxResolution',input.id,review),s.save('fxIssue',input.id,{...issue,verified:true,advice:review.advice}),s.audit('Resolution verified',issue.kind)])
  return json({ok:true})
 }
 if(key==='settings'){
  allow('manage')
  let config=await s.config()
  for(const [field,value] of Object.entries(input)){
   assertInput(Object.hasOwn(configuration,field)&&typeof value===typeof configuration[field],'Unknown setting.')
   if(typeof value==='number')assertInput(Number.isInteger(value)&&value>0&&value<=({tpm:200000,rpm:120,ttl:3600})[field],'Check the budget range.')
   if(typeof value==='string')assertInput(/^[a-zA-Z0-9_.:/-]{1,90}$/.test(value),'Check the model name.')
   config[field]=value
  }
  await db.batch([s.save('config','main',config),s.audit('Settings updated',Object.keys(input).join(', ')),stmt("DELETE FROM ops WHERE tenant=? AND kind IN ('cache','embedding')",tenant)])
  return json(config)
 }
 if(key==='library'){
  allow('manage')
  const {kind,name,action,text,enabled}=input,id=input.id||ident()
  assertInput(validId(id),'Invalid entry.')
  if(input.remove){await db.batch([s.save('library',id,{deleted:true}),s.audit('Removed library item',id)]);return json({ok:true})}
  assertInput(['skill','connector','plugin','knowledge'].includes(kind)&&safeText(name,60)&&safeText(text,3000)&&typeof enabled==='boolean','Provide a name and plain-language instructions.')
  assertInput(['brief','diagnose','task','security','search','math','tool'].includes(action),'Select a supported action.')
  const provider=input.provider||'Custom'
  assertInput(integrations.includes(provider),'Unsupported provider.')
  if(kind==='connector')assertInput(action==='tool','Select a provider tool.')
  if(action==='tool'||kind==='connector')assertInput(validId(input.tool),'Provide an approved tool name.')
  const item={kind,name,action,text,enabled,provider,tool:input.tool||'',id}
  await db.batch([s.save('library',id,item),s.audit('Saved '+kind,name),stmt("DELETE FROM ops WHERE tenant=? AND kind='cache'",tenant)])
  return json(item)
 }
 if(key==='task'){
  allow('create')
  const id=input.id||ident(),old=await s.get('task',id)
  assertInput(validId(id)&&safeText(input.title,170)&&safeText(input.owner,45)&&['Open','In progress','Done'].includes(input.state),'Check the task, owner and status.')
  await db.batch([s.save('task',id,{...old,title:input.title,owner:input.owner,state:input.state,created:old?.created||now}),s.audit('Task '+input.state,input.title)])
  return json({id})
 }
 if(key==='run'){
  allow('create')
  assertInput(safeText(input.question,1600),'Enter a request up to 1,600 characters without markup.')
  const skill=input.skill?(await s.library()).find(k=>k.id===input.skill&&k.enabled&&k.kind!=='knowledge'):null
  if(input.skill&&!skill)throw new Problem(404,'This skill is disabled or missing.')
  if(input.image)assertInput(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(input.image)&&input.image.length<90000,'Upload a smaller image.')
  return json(await runGraph(c,{question:input.question,skill,image:input.image}))
 }
 if(key==='rate'){
  allow('review')
  const run=await s.get('run',input.id)
  assertInput(run&&[0,1].includes(input.rating),'Choose a valid review.')
  await db.batch([s.save('run',input.id,{...run,rating:input.rating}),s.audit('Reviewed agent output',input.id)])
  return json({ok:true})
 }
 throw new Problem(404,'Operation not found.')
}
