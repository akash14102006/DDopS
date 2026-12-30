import assert from 'node:assert/strict'
import {openPostgres} from '../scripts/postgres.mjs'
import {accounts} from '../scripts/accounts.mjs'
import {randomBytes} from 'node:crypto'
import {digest} from '../scripts/outbox.mjs'
import {policies} from '../scripts/policies.mjs'
import {Readable} from 'node:stream'
import {provision} from '../scripts/bootstrap-admin.mjs'
import {TOTP} from 'otpauth'

const env=process.env
assert.equal(env.NODE_ENV,'test')
assert.equal(new URL(env.DDOPS_WEB_POSTGRES).hostname,'127.0.0.1')
const a=openPostgres(env),b=openPostgres(env)
const site=db=>accounts(db,'http://127.0.0.1:8787','sid',{})
const actor='u-'+crypto.randomUUID()
const scope='org-'+crypto.randomUUID()
const sid=digest(randomBytes(32).toString('hex'))
async function passwordLifecycle(){
 const origin='http://127.0.0.1:8787',inbox=[]
 const key=randomBytes(32).toString('base64')
 const service=accounts(b,origin,'sid',{DDOPS_MFA_KEY:key},{
  async verify(){return true},
  async sendMail(m){inbox.push(m);return {accepted:[m.to]}}
 })
 await service.box.verifyMail()
 let hash=''
 async function call(op,data,status=200){
  const req=Object.assign(Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]),{
   headers:{origin,'content-type':'application/json','x-ddops':'console'},
   socket:{remoteAddress:'loopback'},method:data?'POST':'GET'})
  const res={setHeader(k,v){if(k==='Set-Cookie')hash=digest(v.split(';')[0].split('=')[1])},
   writeHead(code){this.status=code;return this},end(body){return JSON.parse(body)}}
  const result=await service.handle(req,res,new URL('/api/account/'+op,origin),hash)
  assert.equal(res.status,status,op)
  return result
 }
 async function link(){
  await service.box.work()
  return inbox.pop().text.split('=')[1].slice(0,43)
 }
 const user={email:crypto.randomUUID()+'@example.invalid',password:randomBytes(24).toString('hex'),terms:policies.hash}
 await call('signup',user,202)
 await call('login',user,401)
 await call('verify',{token:await link(),password:user.password})
 await call('login',user)
 assert.equal((await call('me')).role,'viewer')
 const previous=hash
 await call('forgot',{email:user.email},202)
 const reset={token:await link(),password:randomBytes(24).toString('hex')}
 await call('reset',reset)
 assert.equal(site(a).session(previous),undefined)
 await call('reset',reset,410)
 await call('login',user,401)
 console.log('PostgreSQL signup, verification, reset and replay denial passed')
 const credentials={...user,password:reset.password}
 await call('login',credentials)
 const {actor:target,scope:source}=service.session(hash).user
 const otp=new TOTP({secret:(await call('mfa',{})).seed})
 const {codes}=await call('confirm-mfa',{code:otp.generate({timestamp:Date.now()-30000})})
 await call('login',{...credentials,code:codes[0]})
 const previousHash=hash
 const approval={source,target,tenant:'local',store:env.DDOPS_WEB_STORE_ID,
  environment:'local',operator:'isolated',expires:Date.now()+60000}
 const opts={operator:'isolated',environment:'local',key}
 assert.equal(new URL(env.ISOLATED_OPERATOR_URL).hostname,'127.0.0.1')
 const operator=openPostgres({NODE_ENV:'test',DDOPS_WEB_STORE_ID:env.DDOPS_WEB_STORE_ID,
  DDOPS_BOOTSTRAP_POSTGRES:env.ISOLATED_OPERATOR_URL},null,true)
 try{
  assert.equal(provision(operator,approval,opts),'eligible')
  const apply={...opts,code:otp.generate(),apply:true}
  assert.throws(()=>provision(b,approval,apply),/statement refused/)
  assert.equal(provision(operator,approval,apply),'ok')
  assert.equal(provision(operator,approval,apply),'sealed')
 }finally{operator.close()}
 assert.equal(site(a).session(previousHash),undefined)
 await call('login',{...credentials,code:codes[1]})
 const {team,security}=await call('operations')
 assert.equal(team.find(x=>x.id===target).role,'admin')
 assert.ok(!team.some(x=>x.id===actor))
 assert.equal(security.filter(x=>x.action==='bootstrap'&&x.result==='ok').length,1)
 await call('logout-all',{})
 console.log('Isolated operator, MFA, grant seal, audit and workspace isolation passed')
}

let replacement
try{
 const write=(sql,...args)=>a.prepare(sql).bind(...args).run()
 const first=site(a),other=site(b)
 a.transaction(()=>{
  write("INSERT INTO accounts(id,email,scope,role,state,created,verified,subject) VALUES(?,?,?,'viewer','active',?,?,?)",
    actor,actor+'@example.invalid',scope,Date.now(),Date.now(),crypto.randomUUID())
  write("INSERT INTO choices(actor,purpose,value,hash,at) VALUES(?,'terms',1,?,?)",actor,policies.hash,Date.now())
  write('INSERT INTO account_sessions VALUES(?,?,?,?,?)',sid,actor,Date.now(),Date.now()+60000,1)
 })
 assert.equal(first.session(sid).user.actor,actor)
 assert.equal(other.session(sid).user.role,'viewer')
 // The target is our own adapter on this test's private loopback cluster.
 const query=(db,sql,...values)=>db.prepare(sql).bind(...values).first()
 const pid=query(a,'SELECT pg_backend_pid() AS pid').pid
 const ephemeral=randomBytes(12).toString('hex')
 assert.throws(()=>a.transaction(()=>{
  write('INSERT INTO admission_events(k,t) VALUES(?,?)',ephemeral,Date.now())
  assert.equal(query(b,'SELECT pg_terminate_backend(?,2000) AS ended',pid).ended,true)
  query(a,'SELECT 1')
 }),/Database unavailable/)
 await new Promise(done=>setTimeout(done,650))
 assert.notEqual(query(a,'SELECT pg_backend_pid() AS pid').pid,pid)
 assert.equal(query(a,'SELECT count(*) AS n FROM admission_events WHERE k=?',ephemeral).n,0)
 assert.equal(first.session(sid).user.actor,actor)
 console.log('Channel failure rolled back writes and revalidated the original session')
 const req=Object.assign(Readable.from([]),{headers:{},method:'GET'})
 const res={writeHead(code){this.code=code;return this},end(){}}
 await other.handle(req,res,new URL('http://127.0.0.1:8787/api/account/operations'),sid)
 assert.equal(res.code,403)
 await passwordLifecycle()
 a.close()
 replacement=openPostgres(env)
 const restarted=site(replacement)
 assert.equal(restarted.session(sid).user.scope,scope)
 other.logout(sid)
 assert.equal(restarted.session(sid),undefined)
 assert.throws(()=>openPostgres({...env,DDOPS_WEB_STORE_ID:randomBytes(16).toString('hex')}))
 assert.throws(()=>openPostgres({...env,DDOPS_WEB_POSTGRES:''}))
 const unreachable=new URL(env.DDOPS_WEB_POSTGRES)
 unreachable.port='1'
 assert.throws(()=>openPostgres({...env,DDOPS_WEB_POSTGRES:unreachable.href}),/Database unavailable/)
 console.log('Two web connections, replacement, Viewer denial, revocation and pin rejection passed')
}finally{a.close();b.close();replacement?.close()}
