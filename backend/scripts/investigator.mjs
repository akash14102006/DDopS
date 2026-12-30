import {StateGraph,Annotation,START,END} from '@langchain/langgraph'
import {diagnose,locate} from './diagnosis.mjs'
import {createHash} from 'node:crypto'

const tenant='local:fedex'
const digest=s=>createHash('sha256').update(s).digest('hex').slice(0,24)
function latencyEvidence(requests){
 const [current,...history]=requests
 if(!current||current.category!=='none'||current.ms<1000)return null
 const durations=history.filter(x=>x.operation===current.operation&&x.method===current.method&&x.category==='none').map(x=>x.ms)
 if(durations.length<8)return null
 const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)]
 const typical=median(durations)
 const deviation=median(durations.map(x=>Math.abs(x-typical)))
 const threshold=Math.max(1000,typical*3,typical+6*deviation)
 return current.ms>threshold?{typical,threshold,samples:durations.length}:null
}
const low=new Set(['access','request','cancelled'])
const State=Annotation.Root(Object.fromEntries(['metrics','recentLogs','requests','errors','delivery','cases','ranked','reports','mapped','sql'].map(k=>[k,Annotation()])))
export function investigator({DB,run,read,delivery,bridge}){
 const stmt=(sql,...args)=>DB.prepare(sql).bind(...args)
 const seen=new Set()
 const started=Date.now()
 let snapshot={status:'Waiting for evidence'},pending,timer,stopped=false,stage=[]
 const scope={service:'ddops-website',run,minutes:15}
 const recent=(tool,args)=>read(tool,{...scope,...args}).catch(()=>[])
 const graph=new StateGraph(State)
 function node(name,fn){
  graph.addNode(name,async s=>{
   const result=await fn(s)
   stage.push(name)
   return result
  })
 }
 node('Metrics',async()=>({
  metrics:await Promise.all(['website.volume','website.errors'].map(metric=>recent('recent_metrics',{metric,limit:2})))
 }))
 node('Traces',async()=>({
  requests:await recent('recent_traces',{kind:'http',limit:30}),
  errors:await recent('recent_traces',{anomalous:true,limit:30})
 }))
 node('Logs',async()=>({recentLogs:await recent('recent_logs',{limit:30})}))
 node('Delivery',async()=>({delivery:await delivery()}))
 node('Correlation',async({requests,errors,metrics,delivery,recentLogs})=>{
  const cases=[]
  const unmatched=requests.filter(x=>!recentLogs.some(l=>l.trace_id===x.trace_id&&l.span_id===x.span_id))
  const ids=[...new Set([...(bridge?.backlog()||[]),...errors,...unmatched,...requests.slice(0,1)].map(x=>x.trace_id))].filter(id=>!seen.has(id)).slice(0,5)
  for(const id of ids){
   const evidence=await read('trace_evidence',{trace_id:id}).catch(()=>[])
   const spans=evidence.filter(x=>x.signal==='trace'&&x.trace_id===id)
   if(!spans.length)continue
   const logs=evidence.filter(x=>x.signal==='log'&&x.trace_id===id)
   const failed=spans.filter(x=>x.category!=='none')
   const root=spans.find(x=>!x.parent_id)
   const matches=x=>logs.some(l=>l.span_id===x.span_id&&l.operation===x.operation&&l.category===x.category)
   const missing=!!root&&root.kind==='http'&&!matches(root)&&evidence.length<30
   if(missing&&Date.now()-Date.parse(root.observed_at)<10000)continue
   const latency=!failed.length&&!missing&&root?.span_id===requests[0]?.span_id?latencyEvidence(requests):null
   const candidates=failed.length?failed:missing?[{...root,category:'gap'}]:latency?[{...root,category:'latency'}]:[root||spans[0]]
   cases.push({id,spans,logs,candidates,missing,latency,failed:failed.length,matched:latency?Number(matches(root)):candidates.filter(matches).length,truncated:evidence.length===30})
  }
  const latest=metrics[0][0]
  const prior=metrics[0][1]
  // Counters can advance while spans stop exporting. Allow two export periods for skew.
  if(latest&&prior&&latest.total>prior.total&&Date.parse(latest.observed_at)-Date.parse(requests[0]?.observed_at||new Date(started).toISOString())>15000){
   const orphan=recentLogs.find(l=>l.kind==='http'&&Date.parse(l.observed_at)>Date.parse(prior.observed_at))
   if(orphan&&!requests.some(x=>x.trace_id===orphan.trace_id)){
    const rows=await read('trace_evidence',{trace_id:orphan.trace_id})
    if(rows.length<30&&!rows.some(x=>x.signal==='trace'&&x.span_id===orphan.span_id)){
     const item=gap('gap','HTTP span missing after completion',orphan.observed_at,orphan.trace_id)
     item.logs.push(orphan);cases.push(item)
    }
   }
  }
  const late=Date.now()-Date.parse(latest?.observed_at||new Date(started).toISOString())>30000
  // A quiet website is healthy. Only check for a stalled exporter after recorded traffic.
  if(requests.length&&late&&Date.parse(requests[0].observed_at)>Date.parse(latest?.observed_at||new Date(started).toISOString())){
   cases.push(gap('gap','Counter export overdue',latest?.observed_at||run,requests[0].trace_id))
  }
  if(delivery?.enabled&&delivery.active&&delivery.configured&&delivery.attempt&&Date.now()>Math.max(delivery.next||0,delivery.attempt+delivery.interval*2)+60000){
   cases.push(gap('delivery','Scheduled delivery poll overdue',delivery.attempt))
  }
  return {cases}
 })
 function gap(category,operation,time,trace){
  return {id:category+'-'+time,spans:[],logs:[],candidates:[{kind:category,category,operation,result:'overdue'}],failed:0,missing:true,matched:0,time,trace}
 }
 node('SQL',({cases})=>({sql:cases.map(c=>c.spans.filter(x=>x.kind==='database'&&x.category==='database').map(x=>({operation:x.operation,code:x.sql_code,span:x.span_id})))}))
 node('Code',({cases})=>({mapped:cases.map(c=>[...new Set([...c.candidates,...c.spans.filter(x=>!x.parent_id)].map(locate).filter(Boolean))])}))
 node('Diagnosis',async({cases})=>{
  const ranked=[]
  for(const c of cases){
   const leaves=c.candidates.filter(x=>!c.candidates.some(y=>y.parent_id&&y.parent_id===x.span_id))
   ranked.push(await diagnose(leaves.length?leaves:c.candidates))
  }
  return {ranked}
 })
 node('Judge',({cases,ranked,mapped,sql,metrics,errors})=>({
  reports:cases.map((c,i)=>{
   const ai=ranked[i]
   const focus=c.candidates.find(x=>x.category===ai?.choice)
   if(!focus)return null
   const repeated=errors.filter(x=>x.operation===focus.operation&&x.category===focus.category).length
   const isolated=errors.length<30&&!c.truncated&&c.failed===1&&low.has(focus.category)&&repeated===1&&c.matched===1&&!c.missing
   const verdict=c.missing?'Evidence gap':c.latency?'Latency anomaly':!c.failed?'No anomaly':isolated?'Possible false alarm':c.matched===c.failed?'Correlated failure':'Needs corroboration'
   const id=digest(run+c.id)
   return {id,at:Date.now(),verdict,operation:focus.operation,trace:c.trace||focus.trace_id,
    latency:c.latency,category:focus.category,hypothesis:ai.hypothesis,check:ai.check,neural:ai.neural,tokens:ai.tokens,cached:!!ai.cached,
    spans:c.spans,logs:c.logs,sql:sql[i],files:mapped[i],matched:c.matched,failed:c.failed,
    truncated:c.truncated,missing:c.missing,expectedSince:c.time,metrics:metrics.map(x=>x[0]).filter(Boolean),
    state:verdict==='No anomaly'?'Observed':'Pending'}
  }).filter(Boolean)
 }))
 node('Report',({reports,cases,requests,errors,metrics,delivery})=>{
  for(const r of reports){
   if(r.state==='Pending')stmt("INSERT OR IGNORE INTO ops(tenant,kind,id,body,changed) VALUES(?,'diagnostic',?,?,?)",tenant,r.id,JSON.stringify(r),r.at).run()
  }
  for(const c of cases)seen.add(c.id)
  while(seen.size>2000)seen.delete(seen.values().next().value)
  const last=reports.find(r=>r.trace)||snapshot.latest
  snapshot={status:'Completed',at:Date.now(),steps:[...stage,'Report'],latest:last,requests:requests.length,errors:errors.length,
    saturated:errors.length===30,metrics:metrics.map(x=>x[0]).filter(Boolean),delivery:delivery?.state||'disabled',
    neural:reports.length?reports.every(r=>r.neural):snapshot.neural,tokens:reports.reduce((n,x)=>n+x.tokens,0)}
  return {}
 })
 for(const n of ['Metrics','Traces','Logs','Delivery'])graph.addEdge(START,n)
 graph.addEdge(['Metrics','Traces','Logs','Delivery'],'Correlation')
 for(const n of ['Code','SQL','Diagnosis'])graph.addEdge('Correlation',n)
 graph.addEdge(['Code','SQL','Diagnosis'],'Judge').addEdge('Judge','Report').addEdge('Report',END)
 const workflow=graph.compile()
 // Each scan can read 11 tools. Share one clock between periodic and failure-triggered scans.
 // Six starts per minute leave at least 54 of the 120 reads for interactive queries.
 let earliest=0,deferred
 function scan(){
  if(stopped)return
  const delay=earliest-Date.now()
  if(delay>0){
   deferred??=setTimeout(()=>{deferred=null;scan()},delay).unref()
   return pending
  }
  if(pending)return pending
  clearTimeout(deferred)
  deferred=null
  earliest=Date.now()+10000
  stage=[]
  pending=workflow.invoke({requests:[]}).catch(e=>{
   snapshot={...snapshot,status:'Scan unavailable',attempt:Date.now()}
   console.warn('Investigation unavailable',e.name)
  }).finally(()=>{pending=null})
  return pending
 }
 function summary(){
  const rows=stmt("SELECT body FROM ops WHERE tenant=? AND kind='diagnostic' ORDER BY (json_extract(body,'$.state')='Pending') DESC,changed DESC LIMIT 30",tenant).all().results
  return {...snapshot,running:!!pending,incidents:rows.map(x=>JSON.parse(x.body))}
 }
 function decide(id,state,actor){
  if(!['Approved','Rejected','False alarm'].includes(state))return false
  const now=Date.now()
  const row=stmt("SELECT body FROM ops WHERE tenant=? AND kind='diagnostic' AND id=? AND json_extract(body,'$.state')='Pending'",tenant,id).first()
  if(!row)return false
  const report=JSON.parse(row.body)
  const ops=[stmt("UPDATE ops SET body=?,changed=? WHERE tenant=? AND kind='diagnostic' AND id=? AND body=?",JSON.stringify({...report,state,actor,decided:now}),now,tenant,id,row.body)]
  // Decisions are advisory. Only the manual Tasks form may create a follow-up.
  ops.push(stmt('INSERT INTO ledger(tenant,actor,action,subject,at) SELECT ?,?,?,?,? WHERE changes()=1',tenant,actor,'Investigation '+state,id,now))
  return DB.batch(ops)[0].meta.changes===1
 }
 return {scan,summary,decide,start(){scan();timer=setInterval(scan,Math.max(5000,Math.min(60000,Number(process.env.DDOPS_SCAN_MS)||15000))).unref()},async close(){stopped=true;clearInterval(timer);clearTimeout(deferred);await pending}}
}
