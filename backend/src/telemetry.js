function observedFetch(env,op,url,init){
 return env.MONITOR?env.MONITOR.fetch(op,url,init):fetch(url,init)
}
async function recordIssue(job,{kind,code,signature,count}){
 const {c}=job,s=storage(c),span=job.spans.at(-1)||{}
 const fingerprint=await digest(JSON.stringify([span.operation,span.status,kind,code,signature,!!span.invalid]))
 const old=await s.get('fxIssue',fingerprint)
 const at=Date.now(),cached=await s.get('fxResolution',fingerprint)
 const issue={id:fingerprint,kind,code,operation:span.operation||'sync',http:span.status||null,
  first:old?.first||at,last:at,occurrences:(old?.occurrences||0)+1,affected:count,
  trace:job.trace,transaction:span.transaction||null,request:span.customerTransaction||null,invalid:!!span.invalid,
  advice:cached?.advice||remedies[kind],verified:!!cached,reported:old?.reported||0,
  unmetered:!!old?.unmetered,attempts:job.spans.length,elapsed:at-job.start,
  failures:job.spans.filter(x=>x.error).map(x=>({operation:x.operation,status:x.status,ms:x.end-x.start,error:x.error,span:x.spanId})),
  suggestion:old?.suggestion||null,aiAt:old?.aiAt||null}
 // Never pass raw carrier messages, tenant data, user prompts or identifiers to inference.
 if(kind==='unknown'&&!cached&&(!issue.aiAt||at-issue.aiAt>86400000)&&c.env.STANDALONE&&
  c.env.FEDEX_LOCAL_RCA==='true'&&/^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?\/v1\/?$/.test(c.env.AI_BASE_URL||'')){
  const p={...await s.config(),output:true,privacy:true,injection:true}
  const summary={operation:issue.operation,status:issue.http,count,failed:issue.failures.map(({span,...x})=>x)}
  const run={tokens:0,models:[]}
  issue.aiAt=at
  try{
   const reply=await infer(c,run,p,p.simple,'Suggest one read-only diagnostic check. No assertions about parcels.',JSON.stringify(summary))
   if(reply&&!guard(reply,p))issue.suggestion=reply.slice(0,320)
  }catch{}
  issue.reported+=run.tokens
  issue.unmetered ||= !!run.unmetered||!!run.attempted&&!run.models.length
 }
 await c.db.batch([s.save('fxIssue',fingerprint,issue),s.audit('FedEx API issue',kind+' · '+issue.occurrences+' occurrences')])
 if(!old||issue.occurrences%10===0)console.warn(JSON.stringify({service:'fedex',kind,code,trace:job.trace,transaction:issue.transaction,count:issue.occurrences}))
}
async function measure(c,operation,outcome,ms){
 const id=operation+'-'+outcome
 await c.stmt(`INSERT INTO ops(tenant,kind,id,body,changed) VALUES(?,'fxMetric',?,json_object('n',1,'ms',?),?)
 ON CONFLICT(tenant,kind,id) DO UPDATE SET body=json_object('n',json_extract(body,'$.n')+1,'ms',json_extract(body,'$.ms')+?),changed=excluded.changed`,
 c.tenant,id,ms,Date.now(),ms).run()
}
async function prometheus(c){
 const s=storage(c),metrics=await s.list('fxMetric',300),v=await fedView(c),issues=await s.list('fxIssue',300)
 const lines=['# TYPE ddops_operations_total counter','# TYPE ddops_duration_seconds_sum counter']
 for(const m of metrics){
  const [operation,outcome]=m.id.split('-')
  const labels='{operation="'+operation+'",outcome="'+outcome+'"}'
  lines.push('ddops_operations_total'+labels+' '+m.n,'ddops_duration_seconds_sum'+labels+' '+m.ms/1000)
 }
 lines.push('ddops_fedex_configured '+Number(v.fedex.configured),'ddops_fedex_stale '+v.fedex.stale,
  'ddops_fedex_last_success_seconds '+(v.fedex.last?v.fedex.last/1000:'NaN'),
  'ddops_rca_reported_tokens_total '+issues.reduce((a,x)=>a+x.reported,0))
 return new Response(lines.join('\n')+'\n',{headers:{'content-type':'text/plain; version=0.0.4; charset=utf-8'}})
}
async function emitTelemetry(job){
 const {c,spans,trace}=job
 for(const span of spans)if(!job.internal)await measure(c,span.operation,span.error||'ok',span.end-span.start)
 const base=c.env.OTEL_EXPORTER_OTLP_ENDPOINT
 if(!base)return
 try{
  const url=new URL(base)
  if(url.username||url.password||url.search||url.hash||!(url.protocol==='https:'||c.env.STANDALONE&&url.protocol==='http:'&&['localhost','127.0.0.1','otel-collector'].includes(url.hostname)))return
  const attr=(key,value)=>({key,value:{stringValue:String(value)}})
  const resource={attributes:[attr('service.name','ddops')]},scope={name:'ddops.fedex'},nano=t=>String(t)+'000000'
  const records=spans.map(x=>({traceId:trace,spanId:x.spanId,name:(job.internal?'ddops.':'fedex.')+x.operation,kind:job.internal?2:3,startTimeUnixNano:nano(x.start),endTimeUnixNano:nano(x.end),
   status:{code:x.error?2:1},attributes:[attr('http.response.status_code',x.status),attr('attempt',x.attempt),attr('outcome',x.error||'ok'),...(x.transaction?[attr('fedex.transaction_id',x.transaction)]:[])]}))
  const post=async(path,body)=>{
   const res=await observedFetch(c.env,'otlp.export',base.replace(/\/$/,'')+'/v1/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(2500),redirect:'error'})
   await res.body?.cancel()
   if(!res.ok)throw Error()
  }
  if(records.length)await post('traces',{resourceSpans:[{resource,scopeSpans:[{scope,spans:records}]}]})
  const unique=new Map()
  for(const x of spans.filter(x=>x.error))unique.set(x.operation+x.error,x)
  if(unique.size)await post('logs',{resourceLogs:[{resource,scopeLogs:[{scope,logRecords:[...unique.values()].map(x=>({timeUnixNano:nano(x.end),traceId:trace,spanId:x.spanId,severityNumber:17,body:{stringValue:x.operation+' '+x.error}}))}]}]})
  await measure(c,'otlp','ok',0)
 }catch{await measure(c,'otlp','unavailable',0)}
}

async function observeRequest(c,operation,outcome,start){
 const end=Date.now()
 await measure(c,operation,outcome,end-start)
 if(!c.env.OTEL_EXPORTER_OTLP_ENDPOINT)return
 const span={operation,start,end,status:outcome==='unavailable'?503:200,attempt:1,spanId:ident().replaceAll('-','').slice(0,16)}
 if(outcome==='unavailable')span.error='configuration_unavailable'
 await emitTelemetry({c,spans:[span],trace:c.env.MONITOR?.traceId()||ident().replaceAll('-',''),internal:true})
}
