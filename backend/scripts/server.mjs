import {privateSignals} from './private-signals.mjs'
import {accounts} from './accounts.mjs'
import {publicPage} from './public-pages.mjs'
import {fileURLToPath} from 'node:url'
import monitor from './preload.cjs'
import {authorized,scope as graphScope} from './signals.mjs'
import http from 'node:http'
import {readFileSync,mkdirSync} from 'node:fs'
import {Readable} from 'node:stream'
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto'
import {openDB,hostedDatabase} from './sqlite.mjs'
import {serve,fedView} from '../dist/server/index.js'
const preview=process.argv.includes('--preview')
const port=Number(preview?(process.argv.includes('--port')?process.argv[process.argv.indexOf('--port')+1]:3000):process.env.PORT||8787)
const host=preview?'127.0.0.1':process.env.HOST||'127.0.0.1'
const prod=process.env.NODE_ENV==='production'
const origin=process.env.ORIGIN||'http://127.0.0.1:'+port
if(!preview&&((prod&&!origin.startsWith('https://'))||(!prod&&host!=='127.0.0.1')))throw Error('Configure HTTPS ORIGIN for a network deployment.')
if(prod&&preview)throw Error('Preview disabled in production.')
// Only the pinned AppSail origin may terminate TLS upstream.
const catalyst=prod&&!!process.env.X_ZOHO_CATALYST_LISTEN_PORT&&process.env.DDOPS_CATALYST==='1'
if(catalyst&&(process.env.USERS_FILE||process.env.FEDEX_ENABLED!=='false'||process.env.DDOPS_JURY||
    !/^https:\/\/[a-z0-9-]+\.development\.catalystappsail\.in$/.test(origin)))throw Error('Invalid Catalyst development configuration')
if(preview||process.env.DDOPS_JURY)throw Error('Use verified accounts. Preview and shared sign-in are retired.')
if(prod&&process.env.USERS_FILE)throw Error('Legacy local credentials cannot run in production.')
const appRoot=fileURLToPath(new URL('..',import.meta.url)).replace(/[\\/]$/,'')
const dbPath=process.env.DB_FILE||'data/ddops.db'
mkdirSync('data',{recursive:true})

const pgMode=process.env.DDOPS_STORAGE==='postgres'
if((process.env.DDOPS_STORAGE&&!pgMode)||(process.env.DDOPS_WEB_POSTGRES&&!pgMode)||
   (pgMode&&process.env.DB_FILE))throw Error('Ambiguous database selection')
const DB=pgMode?(await import('./postgres.mjs')).openPostgres(process.env,monitor):
 catalyst?hostedDatabase(process.env,appRoot,monitor):openDB(preview?'data/preview2.db':dbPath,monitor)
const archive=catalyst&&process.env.DDOPS_HISTORY_ENABLED==='1'?
 (await import('./history-sync.mjs')).hostedHistory(DB,process.env):null
const bridge=monitor&&!process.env.DDOPS_STORE&&(catalyst||!process.env.DB_FILE)&&process.cwd()===appRoot?(await import('./bridge.mjs')).createBridge(DB,monitor.run):null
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
}
const cookie=prod?'__Host-ddops':'ddops'
const ttl=8*3600
const signals=privateSignals()
const identity=accounts(DB,origin,cookie)
await identity.box.verifyMail()
identity.maintain()
const maintenance=setInterval(()=>identity.maintain(),60000).unref()
const dispatch=setInterval(()=>identity.box.work().catch(()=>console.warn('Outbox unavailable')),1000).unref()
const runtime={DB,ACCOUNTS:identity,CATALYST:catalyst,STANDALONE:true,LOOPBACK:preview,MONITOR:monitor,OBSERVER:observer?.route,REVIEW:observer?.decide,BRIDGE:bridge?.route,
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
const server=http.createServer((req,res)=>{
 const execute=()=>handleRequest(req,res)
 return pgMode&&monitor?monitor.handle(req,execute):execute()
})
async function handleRequest(req,res){
 try{
  // AppSail terminates TLS and rewrites Host. Pin browser writes to the configured
  // HTTPS origin, never to a client-provided forwarded header.
  const trustedHost=catalyst?(!req.headers.origin||req.headers.origin===origin):req.headers.host===new URL(origin).host
  if(!req.url.startsWith('/')||req.url.startsWith('//')){res.writeHead(400).end();return}
  const url=new URL(req.url,origin)
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('X-Frame-Options','DENY')
  if(prod)res.setHeader('Strict-Transport-Security','max-age=31536000')
  if(!trustedHost)return res.writeHead(403).end()
  if(pgMode&&url.pathname==='/readyz'){
   try{
    const row=DB.prepare('SELECT version FROM installation WHERE pin=?').bind(process.env.DDOPS_WEB_STORE_ID).first()
    if(row?.version!==1)return res.writeHead(503).end()
   }catch{return res.writeHead(503).end()}
  }
  if(req.method==='GET'||req.method==='HEAD'){
   const html=publicPage(url.pathname,process.env.DDOPS_CONTACT)
   if(html){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"})
    return res.end(req.method==='HEAD'?undefined:html)
   }
  }
  if(url.pathname==='/api/session/methods')return res.writeHead(200,{'Content-Type':'application/json'}).end('{"jury":false}')
  const auth=req.headers.authorization?.replace(/^Bearer /,'')
  if(url.pathname==='/internal/run-access'){
   const access=catalyst&&process.env.DDOPS_SERVICE_KEY
   const run=req.headers['x-ddops-run']
   if(!access||access.length<40||req.method!=='POST'||!/^Bearer /.test(req.headers.authorization||'')||
      !timingSafeEqual(Buffer.from(hash(auth)),Buffer.from(hash(access)))||!/^([a-f0-9]{32})$/.test(run||'')){
    res.writeHead(403).end()
    return
   }
   const now=Date.now()
   const permitted=DB.prepare(`SELECT j.actor FROM ai_runs j
     LEFT JOIN run_access g ON g.run=j.id
     LEFT JOIN account_sessions s ON s.digest=g.session AND s.actor=j.actor
     LEFT JOIN accounts a ON a.id=j.actor AND a.revision=s.revision
     WHERE j.id=? AND j.state NOT IN ('cancelled','failed') AND
      (j.actor='system' OR (s.expires>? AND g.deadline>? AND a.state='active' AND a.scope='local'
       AND a.role IN ('admin','reviewer')))`).bind(run,now,now).first()
   res.writeHead(permitted?200:403,{'Content-Type':'application/json'}).end(JSON.stringify({allowed:!!permitted}))
   return
  }
  const sid=req.headers.cookie?.split('; ').find(p=>p.startsWith(cookie+'='))?.slice(cookie.length+1)
  const sessionKey=hash(sid||'')
  if(url.pathname.startsWith('/api/account/'))return await identity.handle(req,res,url,sessionKey,monitor?.handle(req,()=>monitor.traceId()),signals)
  const session=identity.session(sessionKey)||sessions.get(sessionKey)
  const active=()=>!!session&&!auth&&session.expires>Date.now()&&(session.personal?!!identity.session(sessionKey):sessions.get(sessionKey)===session)
  let who=auth?users.get(hash(auth)):session?.expires>Date.now()?session.user:null
  if(url.pathname.startsWith('/personal-graph/')){
   const assets=new Map([['',['index.html','text/html']],['style.css',['style.css','text/css']],['app.js',['app.js','application/javascript']]])
   const asset=assets.get(url.pathname.slice('/personal-graph/'.length))
   if(!asset||req.method!=='GET'||!active()||!who?.account||!who.scope.startsWith('org-'))return res.writeHead(403).end()
   const content=readFileSync(new URL('../graph/public/'+asset[0],import.meta.url))
   res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'self'; frame-ancestors 'self'; object-src 'none'; style-src 'self' 'unsafe-inline'; base-uri 'none'"})
   return res.end(content)
  }
  if(!preview&&url.pathname==='/api/session'&&req.method==='POST'){
   if(req.headers.origin!==origin||!trustedHost){res.writeHead(403).end();return}
   if(!who||!auth){res.writeHead(403).end();return}
   sessions.delete(hash(sid||''))
   const id=random()
   sessions.set(hash(id),{user:who,expires:Date.now()+ttl*1000})
   res.writeHead(catalyst?200:204,{'Content-Type':'application/json','Set-Cookie':cookie+'='+id+'; Path=/; Max-Age='+ttl+'; HttpOnly; SameSite=Strict'+(prod?'; Secure':''),'Cache-Control':'no-store'}).end(catalyst?JSON.stringify({signedIn:true}):undefined);return
  }
  if(!preview&&url.pathname==='/api/logout'&&req.method==='POST'){
   if(req.headers.origin!==origin){res.writeHead(403).end();return}
   identity.logout(sessionKey)
   sessions.delete(hash(sid||''));res.writeHead(catalyst?200:204,{'Content-Type':'application/json','Set-Cookie':cookie+'=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict'+(prod?'; Secure':'')}).end(catalyst?JSON.stringify({signedIn:false}):undefined);return
  }
  if(who?.role==='jury'&&url.pathname!=='/api/me'&&
     (url.pathname.startsWith('/api/')||url.pathname==='/mcp'||url.pathname.startsWith('/ops/graph'))){
   return res.writeHead(403,{'Content-Type':'application/json'}).end('{"error":"Jury access is read-only."}')
  }
  if(who?.account&&who.scope.startsWith('org-')&&url.pathname!=='/api/me'&&
     (url.pathname.startsWith('/api/')||url.pathname==='/mcp'||url.pathname.startsWith('/graph'))){
   res.writeHead(403,{'Content-Type':'application/json'}).end('{"error":"Accept a team invitation to access this workspace."}')
   return
  }
  const headers=new Headers(req.headers)
  headers.delete('oai-authenticated-user-id')
  const abort=new AbortController()
  res.on('close',()=>abort.abort())
  const checkRevocation=session?.personal&&req.method==='GET'&&url.pathname.startsWith('/api/')?setInterval(()=>{
   if(!active()){abort.abort();res.destroy()}
  },2000).unref():null
  if(checkRevocation)res.once('close',()=>clearInterval(checkRevocation))
  const request=new Request(url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Readable.toWeb(req),duplex:'half',signal:abort.signal})
  const sameOrigin=req.headers.origin===origin
  const interactive=!preview&&!auth&&!!who&&session?.expires>Date.now()&&sameOrigin
  const privateReader=!preview&&!!who&&(!req.headers.origin||sameOrigin)&&(!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin')&&trustedHost
  if(archive&&privateReader&&active()&&req.method==='GET'&&url.pathname.startsWith('/api/ops/')){
   archive.sync(req,who,null,active).catch(()=>console.warn('Cloud history sync unavailable'))
  }
  if(url.pathname==='/ops/graph'||url.pathname.startsWith('/ops/graph/')){
   if(!bridge)return res.writeHead(404).end()
   const valid=()=>!auth&&!req.headers['x-fedex-service']&&active()&&authorized(who,privateReader,graphScope)
   return bridge.graph.route(req,res,url,valid,!!who?.guest)
  }
  const env={...runtime,ACCOUNT_SESSION:session?.personal?sessionKey:null,PUBLIC_JURY:!!who?.guest,INTERACTIVE:interactive,PRIVATE_READER:privateReader,ACTIVE_SESSION:active}
  if(who?.account&&req.method==='POST'){
   if(!interactive||req.headers['x-ddops']!=='console')return res.writeHead(403).end()
   try{
    identity.throttle('user:'+who.actor,60)
    identity.throttle('org:'+who.scope,120)
    if(url.pathname==='/api/ops/investigations'){
     identity.throttle('runs:'+who.actor,5)
     identity.throttle('runs:'+who.scope,12)
     identity.throttle('day:'+who.actor,40,86400000)
    }
   }catch(e){return res.writeHead(e.status||503,{'Retry-After':e.wait||60,'Content-Type':'application/json'}).end('{"error":"Admission unavailable or limit reached"}')}
  }
  if(archive&&privateReader&&req.method==='GET'&&active()&&who.account){
  env.ARCHIVE_READ=id=>archive.read(req,who,id,active)
  env.ARCHIVE_SAVE=id=>archive.sync(req,who,id,active)
 }
 const execute=()=>serve(request,env,who)
  const response=await (monitor?monitor.handle(req,execute):execute())
  if(response.status===429&&!response.headers.has('Retry-After'))res.setHeader('Retry-After','60')
  res.writeHead(response.status,Object.fromEntries(response.headers))
  if(response.body){const stream=Readable.fromWeb(response.body);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res)}
  else res.end()
 }catch{if(!res.headersSent)res.writeHead(500);res.end()}
}
setInterval(()=>{for(const [k,v] of sessions)if(v.expires<=Date.now())sessions.delete(k)},60000).unref()
server.listen(port,host,()=>console.log('DDopS listening on '+host+' port '+port))
async function shutdown(){
 clearInterval(dispatch);clearInterval(maintenance)
 fx.stop()
 server.close()
 server.closeAllConnections()
 clearTimeout(arrivalTimer)
 bridge?.close()
 await observer?.close()
 DB.close()
 await monitor?.shutdown()

}
process.once('SIGTERM',shutdown)
process.once('SIGINT',shutdown)
