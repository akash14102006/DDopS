import {localJury,juryLogin} from './jury.mjs'
import {fileURLToPath} from 'node:url'
import monitor from './preload.cjs'
import {authorized,scope as graphScope} from './signals.mjs'
import http from 'node:http'
import {readFileSync,mkdirSync} from 'node:fs'
import {Readable} from 'node:stream'
import {randomBytes,createHash} from 'node:crypto'
import {openDB} from './sqlite.mjs'
import {serve,fedView} from '../dist/server/index.js'
const preview=process.argv.includes('--preview')
const port=Number(preview?(process.argv.includes('--port')?process.argv[process.argv.indexOf('--port')+1]:3000):process.env.PORT||8787)
const host=preview?'127.0.0.1':process.env.HOST||'127.0.0.1'
const prod=process.env.NODE_ENV==='production'
const origin=process.env.ORIGIN||'http://127.0.0.1:'+port
if(!preview&&((prod&&!origin.startsWith('https://'))||(!prod&&host!=='127.0.0.1')))throw Error('Configure HTTPS ORIGIN for a network deployment.')
if(prod&&preview)throw Error('Preview disabled in production.')
// AppSail gets a fresh, isolated read-only account. Never accept the local jury verifier online.
const catalyst=prod&&!!process.env.X_ZOHO_CATALYST_LISTEN_PORT&&process.env.DDOPS_CATALYST==='1'
if(catalyst&&(process.env.USERS_FILE||process.env.FEDEX_ENABLED!=='false'||process.env.DDOPS_JURY||
    !/^https:\/\/[a-z0-9-]+\.development\.catalystappsail\.in$/.test(origin)))throw Error('Invalid Catalyst development configuration')
const jury=catalyst?juryLogin(JSON.parse(readFileSync('cloud-verifier.json','utf8')),true):
 localJury(process.env,preview,host,origin,port)?juryLogin():null
const dbPath=process.env.DB_FILE||'data/ddops.db'
mkdirSync('data',{recursive:true})

const DB=openDB(preview?'data/preview2.db':dbPath,monitor)
const bridge=monitor&&!process.env.DDOPS_STORE&&!process.env.DB_FILE&&process.cwd()===fileURLToPath(new URL('..',import.meta.url)).replace(/[\\/]$/,'')?(await import('./bridge.mjs')).createBridge(DB,monitor.run):null
const observer=monitor?(await import('./observer.mjs')).observer(monitor.run,DB,async()=>{
 if(!runtime.FX?.enabled||runtime.FEDEX_SCOPE!=='local')return null
 const stmt=(sql,...a)=>DB.prepare(sql).bind(...a)
 return (await fedView({env:runtime,scope:'local',tenant:'local:fedex',role:'admin',stmt,
  one:(...a)=>stmt(...a).first(),rows:(...a)=>stmt(...a).all().results})).fedex
},bridge):null
const random=()=>randomBytes(32).toString('base64url')
const hash=s=>createHash('sha256').update(s).digest('hex')
const users=new Map(),sessions=new Map()
if(process.env.USERS_FILE){
 for(const {actor,role,scope,tokenHash} of JSON.parse(readFileSync(process.env.USERS_FILE,'utf8'))){
  if(!/^[a-f0-9]{64}$/.test(tokenHash)||!['admin','operator','reviewer','viewer'].includes(role)||![scope,actor].every(x=>typeof x==='string'&&/^[\w.-]{1,80}$/.test(x)))throw Error('Invalid identity config.')
  users.set(tokenHash,{actor,scope,role})
 }
}else if(prod&&!catalyst)throw Error('USERS_FILE required.')
else if(!preview&&!jury){
 const token=random()
 users.set(hash(token),{actor:'local-admin',scope:'local',role:'admin'})
 // A private local sign-in file avoids placing bearer tokens in service logs.
 const {writeFileSync,chmodSync}=await import('node:fs')
 writeFileSync('data/sign-in.txt',origin+'/#login='+token+'\n',{mode:0o600})
 chmodSync('data/sign-in.txt',0o600)
 console.log('Private local sign-in link saved in data/sign-in.txt')
}
const cookie=prod?'__Host-ddops':'ddops'
const ttl=8*3600
const runtime={DB,CATALYST:catalyst,STANDALONE:true,LOOPBACK:preview,MONITOR:monitor,OBSERVER:observer?.route,REVIEW:observer?.decide,BRIDGE:bridge?.route,
 FEDEX_ENABLED:!preview&&process.env.FEDEX_ENABLED==='true'?'true':'false'}
if(!preview)for(const key of ['FEDEX_SCOPE','FEDEX_METRICS_TOKEN','FEDEX_LOCAL_RCA','AI_BASE_URL','OTEL_EXPORTER_OTLP_ENDPOINT','MCP_PROFILES']){
 runtime[key]=process.env[key]
}
runtime.FEDEX_SCOPE ||= process.env.USERS_FILE?':unbound':'local'
let schedule,carrierCalls=0
const fx=runtime.FX={
 enabled:false,controller:null,checking:false,requires:false,
 credentials(){
  return Object.fromEntries(['FEDEX_CLIENT_ID','FEDEX_CLIENT_SECRET','FEDEX_TRACKING_NUMBERS','FEDEX_DAILY_LIMIT','FEDEX_POLL_SECONDS'].map(k=>[k,process.env[k]]))
 },
 count(){carrierCalls++},
 start(){
  runtime.FEDEX_SERVICE_TOKEN=process.env.FEDEX_SERVICE_TOKEN
  fx.enabled=true
  schedule=setInterval(()=>poll().catch(()=>console.warn('FedEx scheduler unavailable')),60000)
  schedule.unref()
 },
 stop(){
  delete runtime.FEDEX_SERVICE_TOKEN
  fx.enabled=false
  clearInterval(schedule)
  fx.controller?.abort()
  fx.controller=null
  fx.config=null
  fx.clearToken?.()
  console.info(JSON.stringify({integration:'fedex',state:'disabled',scheduler:'stopped',calls:carrierCalls}))
 }
}
fx.stop()
bridge?.start(runtime)
observer?.start()
let arrivalTimer
if(bridge)monitor.onFailure(()=>{
 if(!arrivalTimer)arrivalTimer=setTimeout(()=>{arrivalTimer=null;observer.scan()},1500).unref()
})
async function poll(){
 if(!fx.enabled)return
 const request=new Request(origin+'/api/ops/sync',{method:'POST',headers:{'content-type':'application/json','X-DDOps':'console'},body:'{}'})
 const task=()=>serve(request,runtime,{actor:'poller',scope:runtime.FEDEX_SCOPE,role:'operator'})
 if(monitor)await monitor.worker('fedex.poll',task)
 else await task()
}
const server=http.createServer(async(req,res)=>{
 try{
  // AppSail terminates TLS and rewrites Host. Pin browser writes to the configured
  // HTTPS origin, never to a client-provided forwarded header.
  const trustedHost=catalyst?(!req.headers.origin||req.headers.origin===origin):req.headers.host===new URL(origin).host
  if(!req.url.startsWith('/')||req.url.startsWith('//')){res.writeHead(400).end();return}
  const url=new URL(req.url,origin)
  if(url.pathname==='/api/session/methods'&&req.method==='GET'){
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({jury:!!jury,...(catalyst?{catalyst:true}:{})}))
   return
  }
  const auth=req.headers.authorization?.replace(/^Bearer /,'')
  const sid=req.headers.cookie?.split('; ').find(p=>p.startsWith(cookie+'='))?.slice(cookie.length+1)
  const session=sessions.get(hash(sid||''))
  let who=preview?{actor:'preview',role:'admin',scope:'preview'}:auth?users.get(hash(auth)):session?.expires>Date.now()?session.user:null
  if(!preview&&url.pathname==='/api/session'&&req.method==='POST'){
   if(req.headers.origin!==origin||!trustedHost){res.writeHead(403).end();return}
   if(!auth&&jury){
    const result=await jury(req)
    console.info(JSON.stringify({at:new Date().toISOString(),action:'jury.login',status:result.status}))
    if(!result.user){
     res.writeHead(result.status,{'Cache-Control':'no-store',...(result.retry?{'Retry-After':result.retry}:{})}).end()
     return
    }
    who=result.user
   }else if(!who||!auth){res.writeHead(403).end();return}
   sessions.delete(hash(sid||''))
   const id=random()
   sessions.set(hash(id),{user:who,expires:Date.now()+ttl*1000})
   res.writeHead(catalyst?200:204,{'Content-Type':'application/json','Set-Cookie':cookie+'='+id+'; Path=/; Max-Age='+ttl+'; HttpOnly; SameSite=Strict'+(prod?'; Secure':''),'Cache-Control':'no-store'}).end(catalyst?JSON.stringify({signedIn:true}):undefined);return
  }
  if(!preview&&url.pathname==='/api/logout'&&req.method==='POST'){
   if(req.headers.origin!==origin){res.writeHead(403).end();return}
   sessions.delete(hash(sid||''));res.writeHead(catalyst?200:204,{'Content-Type':'application/json','Set-Cookie':cookie+'=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict'+(prod?'; Secure':'')}).end(catalyst?JSON.stringify({signedIn:false}):undefined);return
  }
  const headers=new Headers(req.headers)
  headers.delete('oai-authenticated-user-id')
  const abort=new AbortController()
  res.on('close',()=>abort.abort())
  const request=new Request(url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Readable.toWeb(req),duplex:'half',signal:abort.signal})
  const sameOrigin=req.headers.origin===origin
  const interactive=!preview&&!auth&&!!who&&session?.expires>Date.now()&&sameOrigin
  const privateReader=!preview&&!!who&&(!req.headers.origin||sameOrigin)&&(!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin')&&trustedHost
  if(url.pathname==='/ops/graph'||url.pathname.startsWith('/ops/graph/')){
   if(!bridge)return res.writeHead(404).end()
   const sessionKey=hash(sid||'')
   const valid=()=>!auth&&!req.headers['x-fedex-service']&&session&&sessions.get(sessionKey)===session&&session.expires>Date.now()&&authorized(who,privateReader,graphScope)
   return bridge.graph.route(req,res,url,valid,!!who?.guest)
  }
  const env={...runtime,PUBLIC_JURY:!!who?.guest,INTERACTIVE:interactive,PRIVATE_READER:privateReader,ACTIVE_SESSION:()=>!!session&&!auth&&sessions.get(hash(sid||''))===session&&session.expires>Date.now()}
  const execute=()=>serve(request,env,who)
  const response=await (monitor?monitor.handle(req,execute):execute())
  res.writeHead(response.status,Object.fromEntries(response.headers))
  if(response.body){const stream=Readable.fromWeb(response.body);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res)}
  else res.end()
 }catch{if(!res.headersSent)res.writeHead(500);res.end()}
})
setInterval(()=>{for(const [k,v] of sessions)if(v.expires<=Date.now())sessions.delete(k)},60000).unref()
server.listen(port,host,()=>console.log('DDopS listening on '+host+' port '+port))
async function shutdown(){
 fx.stop()
 server.close()
 server.closeAllConnections()
 clearTimeout(arrivalTimer)
 bridge?.close()
 await observer?.close()
 DB.close()
 await monitor?.shutdown()
 if(!prod&&!preview&&!jury&&!process.env.USERS_FILE)(await import('node:fs')).rmSync('data/sign-in.txt',{force:true})
}
process.once('SIGTERM',shutdown)
process.once('SIGINT',shutdown)
