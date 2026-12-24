import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {createHash} from 'node:crypto'
import {locate} from './diagnosis.mjs'
import input from '../graph/inputs.cjs'
import model from '../graph/model.cjs'

export const home=resolve('data/graph3d'),scope='ddops-local-signals-v1'
const dir='data/action-graph',publicDir='graph/public/'
const files=new Map([['',['index.html','text/html; charset=utf-8']],['app.js',['app.js','text/javascript']],['style.css',['style.css','text/css']]])
export function adapt(run){
 const revision=createHash('sha256').update(JSON.stringify(readFileSync('dist/server/index.js','utf8'))).digest('hex').slice(0,16)
 const locations=new Map()
 return x=>{
  if(x.signal==='delivery'||x.signal==='agent'&&x.service!=='langgraph')return []
  const base={service:x.service,id:String(x.id),signal:x.signal,observed_at:x.observed_at}
  if(x.signal==='file'){
   if(!x.rule||x.rule==='inventory')return []
   return [{...base,signal:'issue',code:x.rule,line:x.file_line}]
  }
  for(const k of ['trace_id','span_id','method','status','ms','level','event','run','metric','total','result','revision','symbol','due','role','field','verdict','refs','sql_code','fingerprint','value','unit','server','code'])if(x[k]!=null)base[k]=x[k]
  if(x.sql_code!=null)base.sql_code=String(x.sql_code)
  if(x.parent_id||x.parent)base.parent=x.parent_id||x.parent
  const operation=x.operation||x.group
  if(operation)base.group=operation
  if(x.signal==='sql'&&(!x.sql_code||x.sql_code==='unknown'))return []
  if(x.signal!=='trace')return [base]
  const out=[base]
  if(x.kind==='database'||operation?.startsWith('sqlite.')){
   base.db=operation
   if(x.category==='database'&&x.sql_code&&x.sql_code!=='unknown')out.push({...base,signal:'sql',sql_code:String(x.sql_code),fingerprint:model.hash(operation,x.sql_code)})
  }
  if(x.kind&&x.run===run&&x.service==='ddops-website'){
   const key=x.kind+':'+operation
   if(!locations.has(key))locations.set(key,locate(x)?.replaceAll('/','.'))
   const symbol=locations.get(key)
   if(symbol)out.push({signal:'code',id:'code-'+x.id,service:x.service,trace_id:x.trace_id,observed_at:x.observed_at,revision,symbol})
  }
  return out
 }
}
export function authorized(who,privateReader,graphScope){
 return !!privateReader&&graphScope===scope&&who?.scope==='local'&&['admin','reviewer','jury'].includes(who.role)
}
export function signals(run){
 let state={scope,status:'connecting',nodes:[],edges:[]},java,timer,reader,pending,lastStart=0,stopping=false
 const clients=new Map(),publicStreams=new WeakSet()
 let publicView={scope,status:'connecting',nodes:[],edges:[]}
 const hosted=process.env.DDOPS_CATALYST==='1'&&!!process.env.X_ZOHO_CATALYST_LISTEN_PORT
 const reports=new Map()
 function record(id,output){
  if(!hosted||!output?.evidence||!output.as_of)return
  const {evidence,findings,report,specialist,ai,judge}=output
  reports.set(id,{id,created:output.as_of,output:JSON.stringify({evidence,findings,report,specialist,ai,judge})})
  if(reports.size>8)reports.delete(reports.keys().next().value)
 }
 const snapshot=resolve(home,'snapshot.json')
 function send(res,valid){
  if(!valid()){res.end();clients.delete(res);return}
  if(res.writableLength<500000)res.write('data: '+JSON.stringify(publicStreams.has(res)?publicView:state)+'\n\n')
 }
 function publish(next){
  state={...next,scope,tag:model.hash(next.revision,next.status,next.reason,next.limited,next.skipped)}
  try{
   writeFileSync(snapshot+'.new',JSON.stringify(state),{mode:0o600})
   renameSync(snapshot+'.new',snapshot)
  }catch{console.warn('Graph MCP snapshot unavailable')}
  for(const [res,valid] of clients)send(res,valid)
 }
 function stale(reason){
  if(hosted)publicView={...publicView,status:'stale',reason}
  if(state.status!=='stale'||state.reason!==reason)publish({...state,status:'stale',reason})
 }
 function launch(){
  if(java||stopping||Date.now()-lastStart<15000)return
  lastStart=Date.now()
  if(!existsSync(dir+'/SignalProjection.class')||process.env.DDOPS_GRAPH==='off')return stale('Neo4j unavailable')
  const child=java=spawn('java',['-Xms48m','-Xmx208m','-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-cp',dir+';'+dir+'/neo4j-community-5.26.35/lib/*','SignalProjection',dir+'/incidents'],{windowsHide:true,stdio:['pipe','pipe','pipe']})
  child.stderr.resume()
  child.stdin.on('error',()=>child.kill())
  function reset(){if(java!==child)return;java=null;pending=null;if(!stopping)stale('Neo4j unavailable')}
  child.once('error',reset);child.once('exit',reset)
  createInterface({input:child.stdout}).on('line',line=>{
   if(!pending||java!==child||!line.startsWith('{'))return
   const p=pending;pending=null
   try{
    const g=JSON.parse(line)
    if(g.scope!==scope||g.revision!==p.revision||g.nodes.length!==p.nodes||g.edges.length!==p.edges)throw Error()
    for(const n of g.nodes)n.fields=JSON.parse(n.fields)
    g.nodes.sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id))
    g.edges.sort((a,b)=>a.id.localeCompare(b.id))
    publish({...g,...p.meta,status:'connected',readAt:Date.now()})
   }catch{stale('Neo4j readback failed')}
  })
 }
 function tick(){
  if(stopping)return
  if(hosted){
   try{
    const {rows,sources,limited,skipped}=reader.read(reports.values())
    if(sources.observer!=='read')return stale('Telemetry unavailable')
    const g=model.project(rows),revision=model.hash(g)
    if(state.status==='connected'&&revision===state.revision&&Date.now()-state.readAt<10000)return
    const shared=model.project(reader.read([]).rows)
    publicView={...shared,scope,engine:'OpenTelemetry',revision:model.hash(shared),status:'connected',readAt:Date.now()}
    for(const n of [...shared.nodes,...g.nodes])n.fields=JSON.parse(n.fields)
    publish({...g,revision,engine:'OpenTelemetry',limited,skipped,status:'connected',readAt:Date.now()})
   }catch{stale('Projection unavailable')}
   return
  }
  launch()
  if(pending){
   if(Date.now()-pending.at>20000&&state.readAt)stale('Neo4j read delayed')
   if(Date.now()-pending.at>90000)java?.kill()
   return
  }
  if(!java?.stdin.writable)return
  try{
   const {rows,sources,limited,skipped}=reader.read()
   if(sources.observer!=='read'||sources.langgraph!=='read')return stale('Source unavailable')
   const g=model.project(rows),revision=model.hash(g)
   if(state.status==='connected'&&revision===state.revision&&Date.now()-state.readAt<8000)return
   pending={at:Date.now(),revision,nodes:g.nodes.length,edges:g.edges.length,meta:{sources,limited,skipped}}
   java.stdin.write(JSON.stringify({...g,scope,revision})+'\n')
  }catch{pending=null;stale('Source unavailable')}
 }
 function start(){
  mkdirSync(home,{recursive:true,mode:0o700})
  process.env.GRAPH_OBSERVER_DB=resolve('observer/.local/evidence.sqlite')
  process.env.GRAPH_AGENT_DB=resolve('agents/.runtime/runs.db')
  reader=input.source(home,adapt(run))
  publish(state)
  tick();timer=setInterval(tick,2200).unref()
 }
 function route(req,res,url,valid,guest=false){
  if(guest)publicStreams.add(res)
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:")
  if(!valid())return res.writeHead(403).end('Sign in to DDopS to view this graph.')
  if(req.method!=='GET')return res.writeHead(405).end()
  if(url.search)return res.writeHead(404).end()
  if(url.pathname==='/ops/graph')return res.writeHead(302,{Location:'/ops/graph/'}).end()
  const name=url.pathname.slice('/ops/graph/'.length)
  if(files.has(name)){
   const [file,type]=files.get(name)
   return res.writeHead(200,{'Content-Type':type}).end(readFileSync(publicDir+file))
  }
  if(name==='api/graph')return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(guest?publicView:state))
  if(name!=='api/stream')return res.writeHead(404).end()
  if(clients.size>=12)return res.writeHead(429).end()
  res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'})
  clients.set(res,valid);send(res,valid)
  const watch=setInterval(()=>{if(!valid())res.end();else if(!res.writableLength)res.write(': alive\n\n')},2000).unref()
  res.once('close',()=>{clients.delete(res);clearInterval(watch)})
 }
 return {start,route,record,status:()=>state,close(){stopping=true;clearInterval(timer);for(const r of clients.keys())r.end();reader?.close();java?.stdin.end();stale('Host stopped')}}
}
