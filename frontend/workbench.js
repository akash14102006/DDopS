import './motion.js'
import {investigationTitles} from './workspace/titles.mjs'
import {catalog,hostedModel} from './model-catalog.mjs'
let liveEvents,activeThread,restored=false
const scene=name=>'<ddops-motion aria-hidden="true" name="'+name+'"></ddops-motion>'
let desk={runs:[],sources:{},cases:[],journeys:[]}
const privateDesk=()=>me?.local&&['admin','reviewer'].includes(me.role)
const phases={queued:'Queued',submitting:'Connecting',running:'Collecting evidence',awaiting_review:'Awaiting review',complete:'Completed',evidence_only:'Evidence only',unavailable:'Backend unavailable',failed:'Failed',cancelled:'Cancelled',interrupted:'Interrupted',approve:'Approved',reject:'Rejected',send_back:'Returned'}
const formatPhase=s=>phases[s]||s
async function syncDesk(){
 if(!privateDesk())return
 const [p,runs,sources,journeys]=await Promise.all(['incidents','investigations','sources','journeys'].map(k=>ops(k).catch(()=>null)))
 const choices=catalog(sources)
 if(choices.length&&!choices.some(([key])=>key===modelChoice))modelChoice='evidence'
 desk={...p,runsAvailable:Array.isArray(runs),casesAvailable:Array.isArray(p?.cases),cases:p?.cases||[],runs:investigationTitles(runs||[],p?.cases),sources:sources||{},journeys:journeys||[],partial:!p||!runs||!sources||!journeys}
}
function hero(){
 if(!privateDesk())return ''
 const s=desk.sources
 return '<section class="opshero"><div class="heroText"><small>DDopS &nbsp; / &nbsp; OPERATIONS INTELLIGENCE</small><h2>Investigate your workspace</h2><p>'+esc(s.feed||'Source health unavailable')+' · '+esc(s.clock?exact(s.clock):'Clock unavailable')+'</p>'+
 actions(btn('reconcile','Explain errors','Activity','primary'),btn('nav:3',(desk.open??'—')+(desk.open===1?' technical case':' technical cases'),'Layers'),btn('nav:5',(desk.proposals??'—')+(desk.proposals===1?' proposal':' proposals'),'BrainCircuit'))+'</div><div id="networkArt" aria-hidden="true">'+scene(view===5?'investigate':'connections')+'</div></section>'
}
// Replay-safe. A queued run or a historical receipt cannot start the animation.
function modelActivity(events,connected){
 const host=$('#modelActivity')
 if(!host)return
 const latest=events.findLast(e=>['workflow','specialist','diagnosis','judge'].includes(e.node))
 const active=connected&&latest?.phase==='started'&&latest.node!=='workflow'
 if(!active)host.replaceChildren()
 else if(!host.firstChild)host.innerHTML=scene('thinking')
}
function incidentList(){
 if(!privateDesk())return ''
 return '<article class="rows">'+sub('Technical incidents',(desk.open??'—')+' active · '+(desk.pending??'—')+' diagnostic reviews · '+(desk.proposals??'—')+' graph proposals',btn('reconcile','Reconcile errors','Activity','small'))+
 (desk.cases.map(c=>'<details class="caseitem"><summary>'+esc(c.operation)+' · '+esc(c.category)+' · '+c.count+' attempt'+(c.count===1?'':'s')+' · '+esc(c.state)+' · '+esc(exact(c.last_at))+'</summary>'+btn('caseState:'+c.id,'Change case state','ClipboardCheck','small')+
 c.items.map(x=>'<div class="evidence-row"><p>'+esc(x.reason)+'</p><small>'+esc(exact(x.at))+' · '+esc(x.review||'Source event')+'</small>'+
 actions(x.trace?btn('evidence:'+x.trace,x.trace.slice(0,12),'ArrowUpRight','link'):'',x.trace?btn('analyze:'+x.trace,'Investigate','Search','small'):'',can('manage')&&x.review?btn('diagnostic:'+x.id,'Assessment','ClipboardCheck','small'):'')+'</div>').join('')+'</details>').join('')||'<p>'+esc(desk.partial?'Case index unavailable':'No recorded technical incidents.')+'</p>')+'</article>'
}
function journeyList(){
 if(!privateDesk())return ''
 const items=[...new Map(desk.journeys.slice().reverse().map(x=>[x.parcel_hash,x])).values()]
 return '<article class="rows">'+sub('First-party journeys',items.length?'Observed scans only · local workspace':desk.sources.feed||'Shipment feed unavailable')+items.map(x=>'<button class="line" data-a="journey:'+x.parcel_hash+'">'+icon('Package')+'<div><strong>'+esc(x.service)+' · '+esc(x.parcel_hash.slice(0,10))+'</strong><small>'+esc(x.stage)+' · '+esc(exact(x.observed_at))+'</small></div></button>').join('')+'</article>'
}
function sourcePanel(){
 if(!privateDesk())return ''
 const s=desk.sources,m=s.modelReceipt
 return '<article class="rows sourceSetup">'+sub('Local evidence sources','Last verified activity from the server')+scene('connections')+timeline([
 ['OpenTelemetry',s.index?'Run '+s.process+' · last event '+exact(s.index.last_event)+' · missing sequence IDs '+s.index.dropped:'No observed event'],
 ['Read-only MCP',s.discovery?'Discovered '+exact(s.discovery)+' · '+(s.lastTool?s.lastTool.name+' returned '+s.lastTool.count+' rows at '+exact(s.lastTool.at):'No completed read'):'Discovery unavailable'],
 ['SQLite evidence index',s.index?'Watermark '+s.index.watermark+' · last read '+exact(s.index.last_read):'Unavailable'],
 ['LangGraph watcher',s.companion?.status==='unavailable'?'Unavailable · last successful scan '+esc(s.watcher?exact(s.watcher):'unknown'):s.watcher?exact(s.watcher)+' · '+(s.companion?.queue??'—')+' queued':'No successful scan'],
 ['Local language model',m?m.model+' · '+m.status+' · '+exact(m.at):'No verified inference receipt in this session'],
 ['Inference usage',s.companion?.usage?.calls?s.companion.usage.calls+' receipts · '+(s.companion.usage.prompt??'unknown')+' input / '+(s.companion.usage.completion??'unknown')+' output tokens · '+s.companion.usage.unknown+' unmetered':'No measured calls'],
 ['Dispatch events',s.feed||'Unavailable']])+'</article>'
}
function historyPanel(){
 if(!privateDesk())return ''
 return '<article class="rows">'+sub('Investigations','Saved runs and review decisions',btn('refreshDesk','Refresh','RefreshCw','small'))+
 (desk.runs.filter(r=>!r.archived).map(r=>'<button class="line" data-a="thread:'+r.id+'"><i class="tile purple">'+icon('Waypoints')+'</i><div><strong>'+esc(r.title||r.displayTitle||r.question)+'</strong><small>'+esc(exact(r.created))+' · '+esc(r.kind)+' · '+esc(r.id.slice(0,10))+'</small></div><span class="spacer"></span>'+tag(formatPhase(r.state),r.state==='awaiting_review'?'orange':'gray')+'</button>').join('')||blank(desk.partial?'Investigation service unavailable':'Ask a question','Completed runs and review decisions will appear here.','BrainCircuit'))+'</article>'
}
function factsPanel(r){
 const f=r.facts
 if(r.batch)return plain(r).map(x=>'<p>'+esc(x)+'</p>').join('')
 if(!f)return ''
 if(f.heartbeat)return '<div class="answer"><h3>'+esc(f.heartbeat)+' · expected update overdue</h3><p>Last heartbeat · '+esc(exact(f.observed_at))+'</p><p>Expected by · '+esc(exact(f.due))+'</p></div>'
 const q=r.delivery_query??r.output?.sources?.delivery_query
 if(q){
  const scans=(r.output?.sections?.delivery?.timelines||{})
  return '<div class="answer"><h3>'+esc(f.deliveryEvents?f.deliveryEvents+' recorded delivery events':f.feed||'No shipment source connected')+'</h3><p>'+esc(f.deliveryEvents?'Last recorded scan · '+exact(f.to)+' · '+(f.retained??f.deliveryEvents)+' selected. Current physical location is unknown.':'No authorized timeline is available. The last physical location and delay are unknown.')+'</p></div>'+
   Object.entries(scans).map(([id,rows])=>'<h3>Journey · '+esc(id.slice(0,10))+'</h3>'+timeline(rows.map(([at,stage,ref])=>[stage,exact(at)+' · '+ref]))).join('')
 }
 return '<div class="answer"><h3>'+esc((f.lifetimeErrors??'—')+(f.lifetimeErrors===1?' error / ':' errors / ')+(f.lifetimeRequests??'—')+' requests · run '+f.process)+'</h3>'+
 '<p>'+esc('HTTP errors count rejected requests, server failures and aborts. Alerts groups attempts by operation and error. '+f.collectorOpen+' collector cases, '+f.technicalCases+' active technical cases and '+f.pendingDiagnostics+' diagnostic reviews across retained history.')+'</p></div>'+
 '<p>Last counter export · '+esc(exact(f.counterTime))+'</p><p>'+esc(exact(f.from))+' – '+esc(exact(f.to))+'</p><p>'+f.windowRequests+' retained requests · '+f.windowErrors+' errors · '+f.dbErrors+' SQL failures · '+(f.p95ms==null?'Insufficient p95 history':'p95 '+f.p95ms+' ms')+'</p>'+
 (f.priorErrors?'<p>Previous runs in this window · '+esc(f.priorRuns.map(x=>x.run+' ('+x.errors+' errors)').join(', '))+'</p>':'')+'<div class="actions">'+Object.entries(f.outcomes).map(([k,n])=>tag(k+' × '+n)).join('')+'</div>'+
 (r.reconciliation?.length?'<h3>HTTP error reconciliation</h3>'+r.reconciliation.map(x=>'<div class="evidence-row"><strong>'+esc(x.operation)+' · '+esc(x.status||'Aborted')+' · '+esc(x.process)+(x.process!==f.process?' (previous run)':'')+'</strong><p>'+esc(x.reason)+'</p><small>'+esc(exact(x.at))+' · '+esc(x.incident||'No linked case')+' · '+esc(x.state||'Unclassified')+' · '+esc(x.review||'No decision')+'</small>'+btn('evidence:'+x.trace,x.trace.slice(0,12),'ArrowUpRight','link')+'</div>').join(''):'')
}
function reportBody(r){
 const o=r.output,a=o?.ai,j=o?.judge,v=j?.data,review=r.review
 const receipts=[o?.specialist,a,j].filter(x=>x?.receipt)
 const evidence=o?.evidence||[]
 const supported=safeAssessment(o)&&o?.report?.recommendation
 const model=receipts.map(x=>{const m=x.receipt;return [m.role+' · '+m.model,m.request_id+' · '+(m.mode||(m.model===hostedModel?'Groq':'local inference'))+' · '+x.status+' · '+(m.input_tokens??'unknown')+' input / '+(m.output_tokens??'unknown')+' output tokens · '+m.elapsed_ms+' ms']})
 return '<div class="runid"><code>'+esc(r.id)+'</code><span class="runstatus" role="status"><span id="modelActivity"></span>'+tag(formatPhase(r.state),'purple')+'</span></div><h3>'+esc(r.question)+'</h3>'+factsPanel(r)+
 (o?'<h3>'+esc(supported?'Proposed check':v?'Unverified hypothesis':'Evidence only')+'</h3>'+
 (a?.data&&v&&safeAssessment(o)?'<p>'+esc(a.data.hypothesis)+'</p><p>Alternative · '+esc(a.data.alternative)+'</p><p>Missing evidence · '+esc(a.data.gap)+'</p><p>Judge · '+esc(o.report.ai_assessment)+' · '+esc(v.reason)+'</p><p>References · '+esc([...new Set([...a.data.refs,...v.refs])].join(', '))+'</p>':'<p>'+esc(a?.status==='no_evidence'?'No relevant evidence. Model calls skipped.':v?.vote==='contradicted'?'The judge challenged the diagnosis. Recommendation withheld.':'Diagnosis or independent verification unavailable. No validated recommendation.')+'</p>')+
 (supported?'<p>'+esc(supported.read_only_check)+'</p>':'')+
 (v?'<p>Independent vote · '+esc(v.vote)+' · '+esc(o.report.unsupported?'Unsupported claims withheld':o.report.ai_assessment)+'</p>':'')+'<h3>Inference receipts</h3>'+timeline(model)+'<p>'+esc(o.report.packet_chars??'—')+' prompt evidence characters from '+esc(o.report.source_chars??'—')+' serialized characters. Model usage is measured separately.</p>'+'<details><summary>Evidence · '+evidence.length+' records</summary>'+(o.sections?.code?.count?scene('code-review'):'')+evidence.map(x=>'<div class="evidence-row"><code>'+esc(x.ref)+'</code><p>'+esc([x.signal,x.group,x.metric,x.total,x.status,x.stage,x.event,x.sql_code].filter(y=>y!=null).join(' · '))+'</p><small>'+esc(exact(x.observed_at))+'</small>'+(x.trace_id?btn('evidence:'+x.trace_id,'Trace','ArrowUpRight','link'):'')+'</div>').join('')+'</details>':'')+
 '<h3>Server activity</h3><div id="steps">'+stepList(r.events)+'</div>'+
 (review?'<p>Recorded · '+esc(review.choice)+' · '+esc(review.actor)+' · '+esc(review.reason)+' · '+esc(review.acknowledged?'Confirmed by graph':'Confirmation pending')+'</p>'+(review.revision?btn('thread:'+review.revision,'Open revised investigation'):''):r.state==='awaiting_review'&&can('review')?'<h3>Review version '+r.version+'</h3><p>Advisory only. Check the cited events before deciding. No service change, task, external message or rollback is triggered. Delivery impact is unknown without linked evidence.</p>'+area('Decision reason','reviewReason','',240)+actions(...['approve','reject','send_back'].map(k=>btn('vote:'+k,k==='send_back'?'Send back':k==='approve'?'Approve':'Reject'))):'')
}
const stepList=events=>timeline(events.slice(-32).reverse().map(e=>[e.node+' · '+e.phase,[exact(e.at),e.detail?.elapsed_ms!=null?e.detail.elapsed_ms+' ms':'',e.detail?.observations!=null?e.detail.observations+' records':'',e.detail?.status].filter(Boolean).join(' · ')]))
async function thread(id){
 liveEvents?.close()
 const r=await ops('investigations/'+id)
 activeThread=r
 sessionStorage.setItem('ddops-thread',id)
 const ongoing=['queued','running','submitting','interrupted'].includes(r.state)
 if(r.review&&!r.review.acknowledged){
  modal('Investigation',reportBody(r),btn('thread:'+id,'Refresh review','RefreshCw'))
  return
 }
 modal('Investigation',reportBody(r),ongoing?btn('abortRun','Cancel investigation'):actions(btn('retryRun','Retry','RefreshCw','small')))
 if(!ongoing)return
 let disrupted=false
 const s=liveEvents=new EventSource('/api/ops/investigations/'+id+'/events')
 s.onmessage=async e=>{
  if(s!==liveEvents||!$('#modal').open||!$('#steps'))return s.close()
  const x=JSON.parse(e.data)
  if(r.events.some(y=>y.seq===x.seq))return
  r.events.push(x)
  $('#steps').innerHTML=stepList(r.events)
  $('.runid .tag').textContent=x.phase==='started'&&['diagnosis','judge'].includes(x.node)?'Waiting for model':x.node+' · '+x.phase
  modelActivity(r.events,s.readyState===EventSource.OPEN)
  if(x.node==='workflow'){
   s.close()
   await syncDesk()
   if(s===liveEvents&&$('#modal').open&&$('#steps'))await thread(id)
  }
 }
 s.onerror=()=>{
  if(!$('#steps')||s!==liveEvents||!$('#modal').open)return s.close()
  disrupted=true
  modelActivity([],false)
  $('.runid .tag').textContent='Stream interrupted'
  if(!$('#reconnecting'))$('#steps').insertAdjacentHTML('afterbegin','<p id="reconnecting">Activity stream interrupted. Reconnecting…</p>')
  // The browser resumes SSE from the last event. A closed stream needs a fresh status read.
  if(s.readyState===EventSource.CLOSED)setTimeout(()=>{if(s===liveEvents&&$('#steps')&&$('#modal').open)thread(id).catch(error)},4000)
 }
 s.onopen=()=>{
  if(s!==liveEvents||!$('#modal').open)return s.close()
  $('#reconnecting')?.remove()
  if($('.runid .tag')?.textContent==='Stream interrupted')$('.runid .tag').textContent='Stream reconnected'
  // Only the initial snapshot is current. After a disconnect wait for fresh server events.
  if(r.state==='running'&&!disrupted)modelActivity(r.events,true)
 }
}

async function workAction(key,v){
 if(key==='caseState'){
  const c=desk.cases.find(x=>x.id===v)
  return modal('Technical case · '+c.operation,choices('caseStatus',['open','investigating','resolved','dismissed'],c.state)+area('Reason','caseNote','',240),btn('saveState:'+v+':'+c.version,'Record state','Check','primary'))
 }
 if(key==='saveState'){
  const [id,ver]=v.split(':')
  await ops('incidents/'+id,{state:val('caseStatus'),reason:val('caseNote'),version:Number(ver)})
  close();await syncDesk();draw();return
 }
 if(key==='thread')return thread(v)
 if(key==='reconcile'){focusAgent='metric';selectedFiles=[];return submitAction('Request errors',null,1440)}
 if(key==='analyze'){
  focusAgent=v.length===64?'delivery':'auto'
  selectedFiles=[];activeThread=null
  return submitAction(v.length===64?'Delivery history':'Trace review',v)
 }
 if(key==='refreshDesk'){await syncDesk();if($('#modal').open)return historyDrawer();draw();return}
 if(key==='journey'){
  const items=await ops('journeys/'+v)
  return modal('Delivery history',(items.at(-1)?.stage==='delivered'&&items.at(-1).observed_at?scene('handoff'):'')+timeline(items.map(x=>[x.stage,exact(x.observed_at)+' · '+x.service+(x.due?' · expected '+exact(x.due):'')])),btn('analyze:'+v,'Investigate','Activity'))
 }
 if(key==='diagnostic'){observation=await api('observer/summary');return showReport(v)}
 const r=activeThread
 if(key==='abortRun'){modelActivity([],false);await ops('investigations/'+r.id+'/cancel',{});return thread(r.id)}
 if(key==='retryRun'){focusAgent=r.agent||'auto';return submitAction(r.question,r.target,r.minutes)}

 if(key==='vote'){
  const out=await ops('investigations/'+r.id+'/review',{choice:v,version:r.version,digest:r.digest,reason:val('reviewReason')})
  await syncDesk()
  return openChat(out.next||r.id)
 }
}
