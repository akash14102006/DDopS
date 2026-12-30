import {investigator} from './investigator.mjs'
import {connect} from '../observer/connector.cjs'
import {createHash} from 'node:crypto'

const service='ddops-website'
const digest=value=>createHash('sha256').update(value).digest('hex').slice(0,16)
function receipt(actor,action,outcome,count=0){
 console.info(JSON.stringify({at:new Date().toISOString(),component:'observer',actor:digest(actor||'anonymous'),action,outcome,count}))
}

// Keep checking the local transport even when the dashboard is closed.
export function observer(run,DB,delivery,bridge){
 let session,pending,timer,stopped=false,failures=0,retryAt=0
 function reconnect(){
  if(stopped||timer)return
  failures++
  receipt('system','connection','disconnected')
  retryAt=Date.now()+(failures>3?60000:500*2**(failures-1))
  timer=setTimeout(()=>{timer=null;retryAt=0;open()},retryAt-Date.now()).unref()
 }
 function open(){
  if(stopped||session||pending||Date.now()<retryAt)return pending
  pending=connect().then(async client=>{
   if(stopped)return client.close()
   session=client
   bridge?.discovered()
   client.onDisconnect(()=>{if(session===client){session=null;reconnect()}})
   receipt('system','connection','connected')
  }).catch(reconnect).finally(()=>{pending=null})
  return pending
 }
 open()
 const heartbeat=setInterval(async()=>{
  const client=session
  if(!client)return
  try{
   await client.ping()
   if(session===client)failures=0
  }catch{
   if(session!==client)return
   session=null
   reconnect()
   await client.close().catch(()=>{})
  }
 },15000).unref()
 const scope={service,run,minutes:60}
 async function read(tool,args){
  await open()
  if(!session)throw Error('MCP unavailable')
  let rows
  try{({rows}=await session.read(tool,args));bridge?.tool(tool,rows.length)}
  catch(e){bridge?.gap();throw e}
  if(!rows.every(x=>x.service===service&&x.run===run))throw Error('Outside run')
  return rows
 }
 bridge?.registerReader?.(read)
 const agents=investigator({DB,delivery,run,bridge,read})
 let reset=0,remaining=0,inflight=0
 async function route({path,url,scope:tenant,role,actor,request,method,env}){
  const trace=path.match(/^\/api\/observer\/trace\/([a-f0-9]{32})$/)?.[1]
  const action=trace?'trace':path==='/api/observer/summary'?'summary':path==='/api/observer/investigate'?'investigate':'invalid'
  const reply=(code,body)=>{receipt(actor,action,String(code));return Response.json(body,{status:code})}
  if(role!=='admin'||tenant!=='local'||!env.PRIVATE_READER||method!=='GET'||url.search||
     action==='invalid'||request.headers.has('X-FedEx-Service'))return reply(403,{error:'Read denied'})
  if(Date.now()>=reset){remaining=24;reset=Date.now()+60000}
  if(remaining--<=0||inflight>=3)return reply(429,{error:'Read limit reached'})
  let current
  inflight++
  try{
   await open()
   const client=current=session
   if(!client)throw Error()
   async function read(tool,args){
    const {rows}=await client.read(tool,args)
    if(!rows.every(r=>r.service===service&&r.run===run))throw Error()
    bridge?.tool(tool,rows.length)
    receipt(actor,tool,'read',rows.length)
    failures=0
    return rows
   }
   if(trace){
    const rows=await read('trace_evidence',{trace_id:trace})
    if(!rows.every(r=>r.trace_id===trace))throw Error()
    return reply(200,{rows})
   }
   if(action==='investigate'){
    const metrics=await read('recent_metrics',{...scope,limit:5,minutes:15})
    const spans=await read('recent_traces',{...scope,anomalous:true,limit:5,minutes:15})
    const groups=new Map()
    for(const row of spans){
     const key=[row.kind,row.operation,row.status,row.category].join('|')
     if(groups.has(key)){groups.get(key).occurrences++;continue}
     groups.set(key,{span:row,occurrences:1})
    }
    const findings=[]
    for(const item of [...groups.values()].slice(0,3)){
     const {span}=item
     const logs=(await read('trace_evidence',{trace_id:span.trace_id})).filter(x=>
      x.signal==='log'&&x.trace_id===span.trace_id&&x.span_id===span.span_id&&
      Math.abs(Date.parse(x.observed_at)-Date.parse(span.observed_at))<5000)
     findings.push({...item,logs:logs.slice(0,2),confidence:logs.length?'Correlated observation':'Span only',
      missing:[...(!logs.length?['Matching completion log']:[]),...(!metrics.length?['Request metrics']:[]),'Independent cause evidence']})
    }
    return reply(200,{metrics,findings})
   }
   const coverage=[]
   const optional=(tool,args)=>read(tool,args).catch(e=>{
    if(e.code==='MCP_LIMIT')throw e
    coverage.push(args.kind||args.metric);bridge?.gap();return []
   })
   const [traces,volume,errors,external,workers]=await Promise.all([
    optional('recent_traces',{...scope,kind:'http',limit:12}),
    optional('recent_metrics',{...scope,metric:'website.volume',limit:1}),
    optional('recent_metrics',{...scope,metric:'website.errors',limit:1}),
    optional('recent_traces',{...scope,kind:'external',limit:3}),
    optional('recent_traces',{...scope,kind:'worker',limit:3})
   ])
   if(coverage.length===5)throw Error('No tools available')
   const last=traces[0]?.observed_at
   let agentsView
   try{agentsView=agents.summary()}catch{agentsView={status:'Storage unavailable',incidents:[]}}
   return reply(200,{agents:env.PUBLIC_JURY?undefined:agentsView,service,traces,external,workers,volume:volume[0],errors:errors[0],
    coverage,state:coverage.length?'Partial':!last?'No data':Date.now()-Date.parse(last)>120000?'Stale':'Observed'})
  }catch(e){
   // Keep the server alive so exhausting its read budget never resets that budget.
   if(e.code==='MCP_LIMIT')return reply(429,{error:'Observer read limit reached. Retry in a minute.'})
   if(session&&session===current){const old=session;session=null;await old.close().catch(()=>{});reconnect()}
   return reply(503,{error:'Disconnected'})
  }finally{inflight--}
 }
 return {route,scan:agents.scan,start:agents.start,decide:agents.decide,async close(){stopped=true;clearInterval(heartbeat);clearTimeout(timer);await agents.close();await pending;await session?.close()}}
}
