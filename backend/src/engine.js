// Each code is a measured symptom. A match suggests a testable hypothesis, never proof.
const rules = [
 ['Consumer backlog','Event processing is falling behind','tracking-consumer','lag','stalled','Compare partition lag with consumer heartbeats. Check the slowest partition before considering a replay.'],
 ['Schema mismatch','Delivery events are failing validation','event-validator','invalid','schema','Compare the first rejected payload with the active schema and last compatible version.'],
 ['Database contention','Tracking writes are timing out','tracking-store','locks','db_timeout','Inspect blocked transactions and pool saturation around the first timeout.'],
 ['Dependency timeout','Route lookups are timing out','routing-api','latency','timeout','Compare downstream span durations by route and region. Check the dependency health page.'],
 ['Duplicate events','Duplicate scans are reaching tracking','scan-ingress','duplicates','repeated','Compare event IDs and retry headers. Check the deduplication window.'],
 ['Event order','Delivery updates arrived out of sequence','status-projector','late','out_of_order','Compare device clocks, producer sequence numbers and partition keys for affected journeys.'],
 ['Dead-letter routing','Delivery events are entering the dead-letter queue','event-router','dead_letters','rejected','Inspect rejection codes and routing rules on a redacted dead-letter sample.'],
 ['Access failure','Carrier authentication requests are failing','carrier-gateway','denials','forbidden','Check the workload identity and policy change history. Verify expiry without exporting credentials.'],
 ['Stale projection','Tracking still shows an earlier status','tracking-cache','staleness','cache_miss','Compare the stored event version with the read model and invalidation stream.']
].map(([name,title,service,metric,symptom,next])=>({name,title,service,metric,symptom,next}))
const stages=['Scan','Validate','Route','Persist','Publish','Track']
const assertInput=(ok,message)=>{if(!ok)throw new Problem(422,message)}
class Problem extends Error{constructor(status,message){super(message);this.status=status}}
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,79}$/.test(s)
function validate(b,now=Date.now()){
 assertInput(rec(b)&&validId(b.external_id)&&validId(b.service),'Provide a unique external_id and service identifier.')
 assertInput(typeof b.title==='string'&&b.title.trim()&&b.title.length<=130&&!/[\x00-\x1f]/.test(b.title),'Title must be 1–130 characters.')
 assertInput(['P1','P2','P3','P4'].includes(b.priority),'Priority must be P1–P4.')
 assertInput(Number.isSafeInteger(b.at)&&b.at>=946684800000&&b.at<=now+60000,'Use epoch milliseconds for alert time.')
 assertInput(Array.isArray(b.evidence)&&b.evidence.length<=120,'Supply an evidence array with at most 120 records.')
 let ids=new Set()
 for(const e of b.evidence){
  assertInput(rec(e)&&validId(e.id)&&!ids.has(e.id),'Each evidence item needs a unique id.')
  ids.add(e.id)
  assertInput(Number.isSafeInteger(e.at)&&Math.abs(e.at-b.at)<=86400000&&e.at<=now+60000,'Evidence must be within a day of the alert and not in the future.')
  assertInput(['log','trace','metric','database','queue','change','journey','code','analysis'].includes(e.kind)&&validId(e.service)&&validId(e.code),'Invalid evidence kind, service or code.')
  assertInput(typeof e.detail==='string'&&e.detail.length<=350&&!/[\x00-\x1f]/.test(e.detail),'Invalid evidence detail.')
  if(e.kind==='journey')assertInput(stages.includes(e.stage)&&validId(e.shipment)&&['ok','failed','delayed'].includes(e.status),'Journey records need stage, pseudonymous shipment and status.')
  if(e.kind==='metric'){
   assertInput([e.value,e.mean,e.sd].every(n=>Number.isFinite(n)&&Math.abs(n)<1e12)&&e.sd>=0.000001,'Metrics require numeric value, mean and positive sd.')
  }
 }
 const clean=s=>s.replace(/(bearer\s+|(?:password|token|api[_-]?key)\s*[:=]\s*)\S+/ig,'$1[redacted]').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/ig,'[email]')
 const {external_id,service,title,at,priority}=b
 return {external_id,service,title:clean(title),at,priority,evidence:b.evidence.map(e=>{
  const {id,at,kind,service,code,detail}=e
  let item={id,at,kind,service,code,detail:clean(detail)}
  if(kind==='metric')Object.assign(item,{value:e.value,mean:e.mean,sd:e.sd})
  if(kind==='journey')Object.assign(item,{shipment:e.shipment,stage:e.stage,status:e.status})
  return item
 }).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id))}
}
const z=e=>(e.value-e.mean)/e.sd
const refs=list=>list.map(e=>e.id)
function triage(b){
 const selected=b.evidence.filter(e=>e.service===b.service&&Math.abs(e.at-b.at)<=900000)
 const metrics=selected.filter(e=>e.kind==='metric'), abnormal=metrics.filter(e=>z(e)>=3)
 return {selected,metrics,abnormal}
}
function journey(b){
 const events=b.evidence.filter(e=>e.kind==='journey'&&Math.abs(e.at-b.at)<=900000)
 const bad=events.filter(e=>e.status!=='ok'&&e.service===b.service)
 const touched=new Set(bad.map(e=>e.shipment))
 const paths=new Map()
 for(const e of events){
  if(!paths.has(e.shipment))paths.set(e.shipment,[])
  paths.get(e.shipment).push(e)
 }
 const edges=new Map()
 for(const path of paths.values())for(let i=1;i<path.length;i++){
  const a=path[i-1].service,b=path[i].service,k=a+'>'+b
  if(!edges.has(k))edges.set(k,{from:a,to:b,count:0,refs:[]})
  const edge=edges.get(k);edge.count++;edge.refs.push(path[i].id)
 }
 return {bad,impacted:touched.size,observed:paths.size,edges:[...edges.values()]}
}
function telemetry({selected,abnormal}){
 return rules.map(rule=>{
  const metrics=abnormal.filter(e=>e.code===rule.metric)
  const signals=selected.filter(e=>['log','trace','queue','database'].includes(e.kind)&&e.code===rule.symptom)
  return {rule,metrics,signals,strength:Number(!!metrics.length)+Number(!!signals.length)}
 }).filter(r=>r.strength).sort((a,b)=>b.strength-a.strength)
}
function changes(b){
 return b.evidence.filter(e=>['change','code'].includes(e.kind)&&e.service===b.service&&e.at<=b.at&&b.at-e.at<=3600000)
}
function investigate(b){
 const t=triage(b),j=journey(b),rank=telemetry(t),deploys=changes(b),best=rank[0]
 const tie=best&&rank[1]?.strength===best.strength
 const healthy=t.metrics.length>0&&t.metrics.every(e=>Math.abs(z(e))<2)&&!best&&!j.bad.length&&
   t.selected.some(e=>e.kind==='journey'&&e.stage==='Track'&&e.status==='ok')&&
   !t.selected.some(e=>!['metric','journey','change','code','analysis'].includes(e.kind)&&e.code!=='ok')
 const supported=best?.strength===2&&!tie
 const verdict=supported?'Corroborated':healthy?'Likely noise':'Inconclusive'
 const family=supported?best.rule.name:healthy?'Healthy traffic':'Undetermined'
 const summary=supported?best.rule.name+' is the leading explanation. An abnormal metric and a matching operational signal coincide at '+b.service+'.':
  healthy?'Metrics are within the supplied baseline and tracking completed in the observed sample.':
  tie?'Competing explanations have equal support. Check a wider time window before assigning a cause.':
  'The available records do not independently corroborate a single cause.'
 const next=supported?best.rule.next:healthy?'Verify the monitor threshold and inspect another sample before dismissing.':'Collect a matching metric, log or trace and a complete affected journey.'
 const gaps=[]
 if(!j.observed)gaps.push('No delivery journeys were observed. Impact is unknown.')
 else gaps.push('Impact counts unique sampled shipment IDs with a failed or delayed event at this service, not total customers.')
 if(!t.metrics.length)gaps.push('No matching baseline metric in the 15-minute window.')
 if(deploys.length)gaps.push('A nearby change is a lead only. Causality has not been tested.')
 if(rank.length>1)gaps.push('Other signals require investigation: '+rank.slice(1).map(x=>x.rule.name).join(', ')+'.')
 if(!supported&&!healthy)gaps.push('There is insufficient evidence to confirm a cause.')
 if(supported)gaps.push('Correlation does not establish the underlying cause. Verify the suggested check.')
 const hypotheses=rank.map(x=>({name:x.rule.name,refs:refs([...x.metrics,...x.signals]),signals:x.strength}))
 const checks=[
  ['Triage',t.abnormal.length+' of '+t.metrics.length+' local metrics at least 3 standard deviations above baseline.',refs(t.metrics)],
  ['Journey',j.observed?j.impacted+' of '+j.observed+' sampled shipments show delay or failure.':'No matching journey events.',refs(j.bad)],
  ['Telemetry',rank.length?rank.map(x=>x.rule.name+' ('+x.strength+'/2)').join(', '):'No recognized failure signature.',hypotheses.flatMap(x=>x.refs)],
  ['Change',deploys.length+' code or deployment records in the prior hour.',refs(deploys)],
  ['Reviewer',summary,supported?hypotheses[0].refs:refs(t.metrics)]
 ].map(([name,detail,refs])=>({name,detail,refs}))
 const advice=dispatchAdvice(family)
 if(advice)checks[4].detail=advice[1]
 return {engine:'ddops-rules-2',verdict,family,dispatchTitle:advice?.[0]||family,summary:advice?.[1]||summary,next:advice?.[2]||next,gaps,checks,hypotheses,edges:j.edges,affected:j.impacted,observed:j.observed}
}
function features(b){
 const terms=new Set()
 for(const e of b.evidence){
  if(e.service!==b.service||Math.abs(e.at-b.at)>900000)continue
  if(e.kind==='journey'){if(e.status!=='ok')terms.add('journey/'+e.stage+'/'+e.status)}
  else if(e.kind==='metric'){if(z(e)>=3)terms.add('metric/'+e.code)}
  else if(!['change','code','analysis'].includes(e.kind)&&e.code!=='ok')terms.add(e.kind+'/'+e.code)
 }
 return [...terms].sort()
}
function nearest(b,prior){
 const q=new Set(features(b))
 if(!q.size)return []
 const docs=prior.map(row=>({...row,terms:JSON.parse(row.signature)}))
 const count=new Map()
 for(const doc of docs)for(const t of doc.terms)count.set(t,(count.get(t)||0)+1)
 const weight=t=>(1+Math.log((docs.length+1)/((count.get(t)||0)+1)))**2
 const sum=terms=>Array.from(terms).reduce((a,t)=>a+weight(t),0)
 const norm=sum(q)
 return docs.map(({id,title,opened,family,terms})=>{
  const shared=terms.filter(t=>q.has(t))
  const similarity=shared.length?sum(shared)/Math.sqrt(norm*sum(terms)):0
  return {id,title,opened,family,shared,similarity:Math.min(100,Math.round(similarity*100))}
 }).filter(r=>r.similarity>=55&&r.shared.some(t=>!t.startsWith('journey/')))
 .sort((a,b)=>b.similarity-a.similarity||b.opened-a.opened).slice(0,5)
}
function dispatchAdvice(family){
 const guide={
  'Consumer backlog':['Tracking updates are waiting','New scans are reaching the system faster than it can show them. A late update does not prove the vehicle stopped.','Confirm the latest stop with the courier. Ask support to check the waiting updates before promising a new arrival time.'],
  'Schema mismatch':['Some scans cannot be read','The tracking system rejected part of a delivery update.','Ask the depot to confirm the last accepted scan. Keep the rejected record for support.'],
  'Database contention':['Scan updates are taking too long to save','The tracking service is waiting to save several updates at once.','Check whether the scan was saved before asking a courier to submit it again.'],
  'Dependency timeout':['Route information is slow','The route lookup did not finish in time. The last arrival estimate may be outdated.','Confirm the current stop and route with dispatch before changing the arrival estimate.'],
  'Duplicate events':['A scan may have been counted twice','Multiple updates refer to the same scan.','Compare the original receipt and timestamp before arranging another delivery.'],
  'Event order':['Updates arrived in the wrong order','An older update appeared after a more recent scan.','Use the actual scan time to confirm the latest stop with the courier.'],
  'Dead-letter routing':['Some delivery updates need review','Updates could not be sent to their intended destination.','Check the affected stops with the depot and ask support to recover missing updates.'],
  'Access failure':['The carrier connection was refused','Some carrier updates are being rejected.','Contact the integration owner and use the last confirmed handover until access is restored.'],
  'Stale projection':['The tracking view may be out of date','The displayed status differs from a more recent stored update.','Verify the original scan before sharing a new delivery status.']
 }
 return guide[family]
}
