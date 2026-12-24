import {fileURLToPath} from 'node:url'
import {readFileSync} from 'node:fs'

// Only finite diagnostic labels enter the model. No customer fields, SQL, URLs or log text.
const playbooks={
 database:['SQL execution or statement preparation failed','Compare the failing SQLite operation with migrations and database availability.'],
 timeout:['A dependency exceeded its timeout','Check the dependency response time and timeout budget.'],
 network:['A dependency connection failed','Check connectivity to the recorded dependency.'],
 upstream_http:['An upstream service returned an error','Compare the upstream status with the provider response history.'],
 server:['The application returned a server error','Inspect the handler and the first failing child operation.'],
 operation:['A background operation failed','Check the worker completion log and its dependencies.'],
 rate_limit:['A request reached a rate limit','Compare request volume with the configured limit.'],
 access:['Access was denied','Verify the session and role before escalating.'],
 request:['A client request was rejected','Compare the request with the handler contract.'],
 cancelled:['The caller disconnected','Check whether the caller cancelled or retried.'],
 latency:['Request duration exceeded its recent baseline','Compare child span durations and database waits with recent successful calls.'],
 gap:['Expected telemetry stopped arriving','Inspect the exporter and storage health before assuming a service outage.'],
 delivery:['A delivery synchronization is overdue','Check the last confirmed poll and the next scheduled attempt.'],
 none:['No failure observed in this request','No follow-up indicated.']
}
const locations={
 database:['scripts/sqlite.mjs','prepare(sql)'],gap:['observer/instrument.cjs','exportIntervalMillis'],
 delivery:['src/fedex.js','async function fedState'],external:['observer/operations.cjs','async fetch('],
 worker:['observer/operations.cjs','async worker('],
 'api.ops.overview':['src/ops.js','async function overview'], 'api.ops.settings':['src/ops.js',"key==='settings'"],
 'api.me':['src/api.js',"path==='/api/me'"],readyz:['src/api.js',"/readyz"],http:['scripts/server.mjs','http.createServer']
}
export function locate(span){
 const target=span.operation==='api.me'&&span.status===401?['src/api.js',"if(!identity||!roles[identity.role])"]:locations[span.operation]||locations[span.kind]
 if(!target)return null
 const [file,needle]=target
 try{
  const lines=readFileSync(new URL('../'+file,import.meta.url),'utf8').split('\n')
  const i=lines.findIndex(x=>x.includes(needle))
  if(i>=0)return file+':'+(i+1)
 }catch{}
 return null
}
// Alternative diagnostic checks are hypotheses only. Never infer a specific exception from free text.
const alternatives={
 database:['SQLite write or batch error','Check transaction boundaries, write permissions and constraint failures.'],
 server:['HTTP request handler failed','Compare this route with recent successful requests and check deployment changes.'],
 upstream_http:['External HTTP call failed','Compare status codes with upstream authentication and quota limits.'],
 network:['External network request failed','Check name resolution and transport health from the service host.'],
 operation:['Worker execution failed','Check the worker schedule and last completed run.'],
 access:['HTTP access rejected','Check whether the request needed a new sign-in.'],
 request:['Invalid HTTP request','Compare the request method and route with the supported API.'],
 timeout:['External timeout','Compare dependency response duration against the configured deadline.']
}
const sqlCauses={
 1:['SQLite statement or schema error','Check table and column names against the applied migrations.'],
 5:['SQLite database busy','Check for a competing transaction and review the busy timeout.'],
 6:['SQLite table locked','Inspect concurrent operations on the affected database.'],
 8:['SQLite read-only error','Verify the database and directory permissions.'],
 10:['SQLite I/O error','Check storage health and the database journal.'],
 13:['SQLite storage full','Check space available to the database and its journal.'],
 19:['SQLite constraint violation','Compare the write with unique, foreign key and required-field constraints.']
}
let model,load
const vectors=new Map()
const cache=new Map()
export async function diagnose(spans){
 const candidates=spans.filter(x=>Object.hasOwn(playbooks,x.category))
 const keys=[...new Set(candidates.map(x=>x.category))].sort()
 if(!keys.length)return null
 const query=[...new Set(candidates.map(x=>[x.kind,x.operation,x.category,x.result,x.sql_code??'',x.status??''].join(' ')))].slice(0,5).join(' ')
 const key=keys.join(',')+'|'+query
 if(cache.has(key))return {...cache.get(key),tokens:0,cached:true}
 const options=keys.flatMap(k=>{
  const code=candidates.find(x=>x.category===k)?.sql_code
  const primary=k==='database'&&code?sqlCauses[code&255]:null
  const rows=primary?[primary]:[playbooks[k]]
  if(!primary&&alternatives[k]&&(k!=='database'||candidates.some(x=>x.operation==='sqlite.write'||x.operation==='sqlite.batch')))rows.push(alternatives[k])
  return rows.map(([hypothesis,check])=>({choice:k,hypothesis,check}))
 })
 let selected=options[0],tokens=0,neural=false
 try{
  load??=import('@huggingface/transformers').then(({pipeline,env})=>{
   env.allowRemoteModels=false
   return pipeline('feature-extraction',fileURLToPath(new URL('../models/minilm',import.meta.url)),{dtype:'q8',local_files_only:true,session_options:{intraOpNumThreads:1,interOpNumThreads:1}})
  })
  model=await load
  const labels=options.map(x=>x.hypothesis)
  const texts=[query,...labels.filter(x=>!vectors.has(x))]
  tokens=Number(model.tokenizer(texts,{padding:true,truncation:true}).attention_mask.data.reduce((n,t)=>n+BigInt(t),0n))
  const [q,...v]=(await model(texts,{pooling:'mean',normalize:true})).tolist()
  v.forEach((row,i)=>vectors.set(texts[i+1],row))
  const scores=options.map(option=>({option,score:vectors.get(option.hypothesis).reduce((n,x,j)=>n+x*q[j],0)}))
  selected=scores.sort((a,b)=>b.score-a.score)[0].option
  neural=true
 }catch{load=null}
 const out={...selected,neural,tokens}
 if(neural){
  if(cache.size>=128)cache.delete(cache.keys().next().value)
  cache.set(key,out)
 }
 return out
}
