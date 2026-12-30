import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {randomBytes} from 'node:crypto'
import {TOTP} from 'otpauth'
import {openDB} from '../scripts/sqlite.mjs'
import {provision} from '../scripts/bootstrap-admin.mjs'
import {accounts} from '../scripts/accounts.mjs'
import {policies} from '../scripts/policies.mjs'
import {digest} from '../scripts/outbox.mjs'
const origin='http://127.0.0.1:8787'
async function harness(t,env={},beforeSend=()=>{},verify=async()=>true){
 const db=openDB(),mail=[]
 t.after(()=>db.close())
 const key=randomBytes(32).toString('base64')
 const app=accounts(db,origin,'sid',{...env,DDOPS_MFA_KEY:key,DDOPS_ANALYTICS_APPROVED:'1',POSTHOG_HOST:'https://eu.i.posthog.com',POSTHOG_PROJECT_TOKEN:'test-only'},
 {verify,async sendMail(m){await beforeSend(m);mail.push(m);return {accepted:[m.to]}}})
 await app.box.verifyMail()
 let sid=''
 async function call(op,data,expected=200,source=origin){
  const req=Object.assign(Readable.from(data?[Buffer.from(JSON.stringify(data))]:[]),{headers:{origin:source,'content-type':'application/json','x-ddops':'console'},socket:{remoteAddress:'loopback'},method:data?'POST':'GET'})
  const res={setHeader(k,v){if(k==='Set-Cookie')sid=digest(v.split(';')[0].split('=')[1])},writeHead(status){this.status=status;return this},end(s){return JSON.parse(s)}}
  const body=await app.handle(req,res,new URL('/api/account/'+op,origin),sid)
  assert.equal(res.status,expected,op+' '+(body.error||''))
  return body
 }
 const user={email:'isolated@example.invalid',password:randomBytes(20).toString('hex'),terms:policies.hash}
 async function receive(){
  await app.box.work()
  return mail.at(-1).text.split('=')[1].slice(0,43)
 }
 async function enroll(){
  await call('signup',user,202)
  const token=await receive()
  await call('verify',{token,password:user.password})
  await call('login',user)
  return token
 }
 return {user,call,enroll,receive,app,db,key,sid:()=>sid}
}
test('Brevo 525 during reset delivery retains one job until SMTP reconnects',async t=>{
 const now=Date.UTC(2026,11,30,13)
 t.mock.timers.enable({apis:['Date'],now})
 let attempts=0
 const {user,call,enroll,receive,app,db}=await harness(t,{SMTP_HOST:'smtp-relay.brevo.com'},m=>{
  if(m.subject.includes('Reset')&&++attempts===1)throw Object.assign(Error('private reply'),{responseCode:525,code:'EAUTH'})
 })
 await enroll()
 await call('forgot',{email:user.email},202)
 await app.box.work()
 assert.equal(app.box.mailState,'ip_blocked')
 const job=()=>db.prepare("SELECT id,state,attempt,due FROM jobs WHERE kind='reset'").bind().first()
 const paused=job()
 assert.equal(paused.state,'retry')
 assert.equal(paused.due,now+30*60000)
 t.mock.timers.tick(30*60000-1)
 await app.box.work()
 assert.equal(attempts,1)
 t.mock.timers.tick(1)
 const token=await receive()
 assert.equal(app.box.mailState,'ready')
 assert.equal(job().id,paused.id)
 assert.equal(job().state,'accepted')
 assert.equal(attempts,2)
 const password=randomBytes(20).toString('hex')
 await call('reset',{token,password})
 await call('login',{...user,password})
 await app.box.work()
 assert.equal(attempts,2)
})

test('Hosted reset references correlate private delivery outcomes without revealing eligibility',async t=>{
 const {user,call,enroll,receive,db}=await harness(t,{DDOPS_CATALYST:'1'})
 const log=t.mock.method(console,'info',()=>{})
 const absent=await call('forgot',{email:'no-user@example.invalid'},202)
 await enroll()
 const sent=await call('forgot',{email:user.email},202)
 const token=await receive()
 const repeated=await call('forgot',{email:user.email},202)
 assert.deepEqual(sent,absent)
 assert.deepEqual(repeated,absent)
 const rows=log.mock.calls.map(c=>JSON.parse(c.arguments[0])).filter(x=>x.kind==='reset')
 assert.deepEqual(rows.map(x=>x.state),['account_absent','queued','accepted','cooldown'])
 assert.match(rows[1].request,/^[0-9a-f-]{36}$/)
 assert.match(rows[1].job,/^[0-9a-f]{24}$/)
 assert.equal(rows[2].job,rows[1].job)
 const job=db.prepare("SELECT id FROM jobs WHERE kind='reset'").bind().first()
 for(const secret of ['@',token,user.password,job.id])assert.ok(!JSON.stringify(rows).includes(secret))
})

test('Terms, origin, verification, replay, MFA, recovery and logout',async t=>{
 const {call,user,enroll,app,sid}=await harness(t)
 await call('signup',user,403,'https://example.invalid')
 await call('signup',{...user,terms:'old'},409)
 const token=await enroll()
 await call('verify',{token,password:user.password},410)
 await call('operations',null,403)
 const hash=sid()
 assert.equal(app.session(hash).user.role,'viewer')
 const {seed}=await call('mfa',{})
 const code=new TOTP({secret:seed}).generate()
 const {codes}=await call('confirm-mfa',{code})
 assert.equal(app.session(hash),undefined)
 await call('login',{...user,code},401)
 await call('login',{...user,code:codes[0]})
 await call('logout-all',{})
 await call('login',{...user,code:codes[0]},401)
})
test('Consent withdrawal purges pending events, reset revokes sessions, deletion denies reentry',async t=>{
 const {call,user,enroll,app,sid,receive,db}=await harness(t)
 await enroll()
 const first=sid()
 assert.equal((await call('export',{})).events.length,0)
 await call('consent',{value:true})
 app.box.capture(app.session(first).user.actor,'feature_used')
 assert.equal((await call('export',{})).events.length,1)
 await call('consent',{value:false})
 assert.equal((await call('export',{})).events.length,0)
 await call('forgot',{email:user.email},202)
 const token=await receive(),password=randomBytes(21).toString('hex')
 await call('reset',{token,password})
 assert.equal(app.session(first),undefined)
 await call('reset',{token,password},410)
 await call('login',user,401)
 await call('login',{...user,password})
 await call('delete',{confirm:'DELETE'})
 await call('me',null,401)
 await call('login',{...user,password},401)
 assert.equal(db.prepare('SELECT count(*) n FROM privacy').bind().first().n,1)
 for(let i=0;i<4;i++)await app.box.work()
 app.maintain()
 const erased=db.prepare('SELECT email,state,password,google FROM accounts').bind().first()
 assert.deepEqual({...erased},{email:null,state:'closed',password:null,google:null})
})
test('Expired links, cross-tenant access and request floods are denied',async t=>{
 const {call,user,db,receive,app}=await harness(t)
 await call('signup',user,202)
 const token=await receive()
 db.prepare('UPDATE account_links SET expires=0').bind().run()
 await call('verify',{token,password:user.password},410)
 await call('login',user,401)
 await call('operations',null,401)
 for(let i=0;i<3;i++)app.throttle('test',3)
 assert.throws(()=>app.throttle('test',3),e=>e.status===429&&e.wait>0)
})

test('Processor erasure keeps only a private deletion handle until a receipt is recorded',async t=>{
 const {confirmErasure}=await import('../scripts/erasure.mjs')
 const {call,enroll,db}=await harness(t)
 await enroll()
 await call('consent',{value:true})
 const ref=randomBytes(20).toString('hex')
 db.prepare('INSERT INTO analytics_erasure(id,actor,scope,subject,attempted) SELECT ?,id,scope,subject,? FROM accounts').bind(ref,Date.now()).run()
 const row=()=>db.prepare('SELECT * FROM analytics_erasure WHERE id=?').bind(ref).first()
 const subject=row().subject
 const ticket=randomBytes(9).toString('hex')
 assert.throws(()=>confirmErasure(db,ref,ticket,{}),/No pending/)
 await call('request',{kind:'vendor erasure',note:''})
 assert.equal((await call('me')).consent,false)
 assert.ok(row().requested)
 assert.equal(row().subject,subject)
 assert.ok(!JSON.stringify(await call('export',{})).includes(subject))
 assert.throws(()=>confirmErasure(db,ref,ticket,{DDOPS_LEGAL_HOLD:'1'}),/hold/)
 assert.throws(()=>confirmErasure(db,ref,''),/ticket/)
 confirmErasure(db,ref,ticket,{})
 assert.equal(row().subject,null)
 assert.equal(row().receipt,ticket)
 assert.throws(()=>confirmErasure(db,ref,ticket,{}),/No pending/)
})

test('An in-flight message keeps its link and expired verify and reset links fail closed',async t=>{
 const {user,call,receive,db,app}=await harness(t)
 const sql=(q,...p)=>db.prepare(q).bind(...p)
 await call('signup',user,202)
 const token=await receive()
 const a=sql('SELECT * FROM accounts').first()
 sql("UPDATE jobs SET state='running' WHERE kind='verify'").run()
 app.box.send(a,'verify')
 assert.equal(sql("SELECT count(*) n FROM jobs WHERE kind='verify'").first().n,1)
 assert.equal(sql("SELECT proof FROM account_links").first().proof,digest(token))
 sql('UPDATE account_links SET expires=1').run()
 await call('verify',{token,password:user.password},410)
 sql("UPDATE jobs SET state='accepted'").run()
 app.box.send(a,'verify')
 await call('verify',{token:await receive(),password:user.password})
 await call('forgot',{email:user.email},202)
 const reset=await receive()
 sql('UPDATE account_links SET expires=1').run()
 await call('reset',{token:reset,password:randomBytes(20).toString('hex')},410)
 await call('login',user)
})

test('A fresh session grants admin reads only to the designated MFA account',async t=>{
 const {user,call,enroll,app,db,key,sid,receive}=await harness(t)
 const sql=(q,...p)=>db.prepare(q).bind(...p)
 await enroll()
 const {actor:target,scope:source}=app.session(sid()).user
 const {seed}=await call('mfa',{})
 const otp=new TOTP({secret:seed})
 const {codes}=await call('confirm-mfa',{code:otp.generate({timestamp:Date.now()-30000})})
 await call('login',{...user,code:codes[0]})
 const previous=sid()
 const approval={source,target,tenant:'local',store:sql('SELECT id FROM bootstrap_store').first().id,
  environment:'local',operator:'owner',expires:Date.now()+60000}
 assert.equal(provision(db,approval,{environment:'local',operator:'owner',key,code:otp.generate(),apply:true}),'ok')
 assert.equal(app.session(previous),undefined)
 await call('login',{...user,code:codes[1]})
 const team=(await call('operations')).team
 assert.equal(team.find(x=>x.id===target).role,'admin')
 const jury={...user,email:'judge@example.invalid'}
 await call('logout-all',{})
 await call('signup',jury,202)
 await call('verify',{token:await receive(),password:jury.password})
 await call('login',jury)
 await call('jury',null,403)
 await call('request-access',{role:'admin',scope:'other'})
 await call('request-access',{},409)
 const actor=app.session(sid()).user.actor
 assert.equal((await call('me')).access.state,'pending')
 await call('approve-access',{role:'reviewer',actor},403)
 await call('cancel-access',{})
 await call('request-access',{})
 await call('login',{...user,code:codes[3]})
 const requests=(await call('operations')).access
 assert.equal(requests.length,1)
 assert.equal(requests[0].id,actor)
 await call('approve-access',{actor,role:'admin'},403)
 await call('approve-access',{actor,role:'jury'})
 await call('approve-access',{actor,role:'jury'},409)
 await app.box.work()
 assert.equal((await call('operations')).access.length,0)
 await call('login',jury)
 assert.equal(app.session(sid()).user.role,'viewer')
 await call('join',{scope:'local'})
 assert.equal(app.session(sid()),undefined)
 await call('login',jury)
 assert.equal(app.session(sid()).user.role,'jury')
 await call('operations',null,403)
 for(const [id,actor,kind] of [['public','system','auto'],['private',target,'manual'],['foreign',target,'auto']]){
  sql("INSERT INTO ai_runs(id,actor,request_key,question,created,version,kind,state) VALUES(?,?,?,'confidential',1000,1,?,'complete')",id,actor,id,kind).run()
 }
 assert.deepEqual(await call('jury'),{records:[{created:1000,state:'complete'}]})
 const judgeSession=sid()
 const judge=app.session(judgeSession).user.actor
 await call('login',{...user,code:codes[2]})
 await call('remove',{actor:judge})
 assert.equal(app.session(judgeSession),undefined)
 await call('logout-all',{})
 const viewer={...user,email:'independent@example.invalid'}
 await call('signup',viewer,202)
 await call('verify',{token:await receive(),password:viewer.password})
 await call('login',viewer)
 await call('operations',null,403)
 await call('invite',{email:'blocked@example.invalid',role:'reviewer'},403)
 assert.equal(sql('SELECT count(*) n FROM team_invites').first().n,0)
 assert.equal(sql("SELECT count(*) n FROM accounts WHERE role='admin'").first().n,1)
})

test('Sign-in notifications respect the account preference, cooldown and withdrawal',async t=>{
 const {enroll,user,call,db}=await harness(t)
 await enroll()
 const count=()=>db.prepare("SELECT count(*) n FROM jobs WHERE kind='login' AND state='queued'").bind().first().n
 assert.equal((await call('me')).loginEmail,false)
 await call('notifications',{value:true})
 assert.equal((await call('me')).loginEmail,true)
 await call('login',user)
 await call('login',user)
 assert.equal(count(),1)
 await call('notifications',{value:false})
 assert.equal(count(),0)
 assert.equal((await call('me')).loginEmail,false)
})

test('Google-only enrollment binds the link to the verified account and preserves Viewer isolation',async t=>{
 const {call,db,user,enroll,receive,app,sid}=await harness(t)
 await enroll()
 const original=sid(), actor=app.session(original).user.actor
 const sql=(q,...v)=>db.prepare(q).bind(...v)
 await call('setup-link',{},403)
 sql("UPDATE accounts SET google=?,password=NULL WHERE id=?",randomBytes(24).toString('hex'),actor).run()
 await call('setup-link',{})
 await call('setup-link',{},429)
 const token=await receive()
 const next=randomBytes(26).toString('hex')
 await call('set-password',{token:randomBytes(32).toString('base64url'),password:next},410)
 sql('UPDATE account_sessions SET created=created-360000 WHERE actor=?',actor).run()
 await call('set-password',{token,password:next},403)
 sql('UPDATE account_sessions SET created=? WHERE actor=?',Date.now(),actor).run()
 await call('set-password',{token,password:next})
 assert.equal(app.session(original),undefined)
 await call('set-password',{token,password:next},401)
 await call('login',{email:user.email,password:next})
 await call('operations',null,403)
 const {seed}=await call('mfa',{})
 const {codes}=await call('confirm-mfa',{code:new TOTP({secret:seed}).generate()})
 await call('login',{email:user.email,password:next},401)
 await call('login',{email:user.email,password:next,code:codes[0]})
 const profile=await call('me')
 assert.equal(profile.role,'viewer')
 assert.equal(profile.mfa,true)
 assert.equal(profile.google,true)
 assert.ok(profile.events.some(e=>e.result==='ok'&&e.action==='set-password'))
 await call('operations',null,403)
})

test('Sign-in diagnostics separate account failures without leaking identity to the client or logs',async t=>{
 const {user,call,receive,db,sid}=await harness(t,{DDOPS_CATALYST:'1'})
 const warnings=t.mock.method(console,'warn',()=>{})
 const absent=await call('login',user,401)
 await call('signup',user,202)
 assert.deepEqual(await call('login',user,401),absent)
 const token=await receive()
 await call('verify',{token,password:user.password})
 assert.deepEqual(await call('login',{...user,password:user.password+'!'},401),absent)
 db.prepare('UPDATE accounts SET google=?,password=NULL WHERE email=?').bind(randomBytes(12).toString('hex'),user.email).run()
 assert.deepEqual(await call('login',user,401),absent)
 assert.equal(sid(),'')
 const logs=warnings.mock.calls.map(c=>JSON.parse(c.arguments[0]))
 assert.deepEqual(logs.map(x=>x.reason),['account_absent','verification_required','password_mismatch','google_only'])
 const audit=db.prepare("SELECT request_id FROM security_events WHERE action='login' AND result='denied' ORDER BY seq").bind().all().results
 assert.deepEqual(logs,audit.map((r,i)=>({event:'password_login_denied',request:r.request_id,reason:logs[i].reason})))
})

test('Google callback rejects ambiguous or missing state and exposes only an audit reference',async t=>{
 const {app,db}=await harness(t,{DDOPS_CATALYST:'1',GOOGLE_CLIENT_ID:'isolated',GOOGLE_CLIENT_SECRET:randomBytes(32).toString('hex')})
 const warnings=t.mock.method(console,'warn',()=>{})
 const state=randomBytes(32).toString('base64url')
 const code=randomBytes(16).toString('hex')
 for(const suffix of ['','?state='+state+'&state='+state,'?state='+state]){
  const req={method:'GET',headers:{cookie:'oidc='+state}}
  const res={writeHead(status,h){this.status=status;this.location=h.Location;return this},end(){}}
  await app.handle(req,res,new URL('/api/account/callback'+suffix+(suffix?'&':'?')+'code='+code,origin),'')
  assert.equal(res.status,303)
  assert.match(res.location,/^\/#google-error=[a-f0-9-]{36}$/)
  const id=res.location.split('=')[1]
  const audit=db.prepare('SELECT action,result FROM security_events WHERE request_id=?').bind(id).first()
  assert.deepEqual({...audit},{action:'callback',result:'denied'})
  assert.deepEqual(JSON.parse(warnings.mock.calls.at(-1).arguments[0]),{event:'google_login_denied',request:id,
   reason:suffix==='?state='+state?'expired_or_used':'state_mismatch'})
 }
 assert.equal(db.prepare('SELECT count(*) n FROM account_sessions').bind().first().n,0)
})

test('Pending and Google-only accounts receive the same reset response without creating a job',async t=>{
 const {call,user,db}=await harness(t,{DDOPS_CATALYST:'1'})
 const log=t.mock.method(console,'info',()=>{})
 await call('signup',user,202)
 const pending=await call('forgot',{email:user.email},202)
 db.prepare("UPDATE accounts SET state='active',verified=?,google='test-subject',password=NULL WHERE email=?").bind(Date.now(),user.email).run()
 const google=await call('forgot',{email:user.email},202)
 assert.deepEqual(google,pending)
 assert.deepEqual(Object.keys(google),['message'])
 const rows=log.mock.calls.map(c=>JSON.parse(c.arguments[0])).filter(x=>x.kind==='reset')
 assert.deepEqual(rows.map(x=>x.state),['not_verified','no_password'])
 assert.ok(rows.every(x=>x.event==='account_mail_request'&&!x.job))
 assert.notEqual(rows[0].request,rows[1].request)
 assert.equal(db.prepare("SELECT count(*) n FROM jobs WHERE kind='reset'").bind().first().n,0)
})

test('Google setup verifies SMTP before queueing and respects a Brevo block',async t=>{
 let checks=0
 const {call,db,enroll}=await harness(t,{SMTP_HOST:'smtp-relay.brevo.com'},()=>{},async()=>{
  if(++checks>1)throw Object.assign(Error(),{responseCode:525})
  return true
 })
 await enroll()
 db.prepare('UPDATE accounts SET google=?,password=NULL').bind(randomBytes(24).toString('hex')).run()
 await call('setup-link',{},409)
 await call('setup-link',{},409)
 assert.equal(checks,2)
 assert.equal(db.prepare("SELECT count(*) AS n FROM jobs WHERE kind='setup'").bind().first().n,0)
})

test('Delayed setup cannot outlive Google sign-in',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()})
 let sent=0
 const {call,db,enroll,app}=await harness(t,{},()=>{sent++})
 await enroll()
 db.prepare('UPDATE accounts SET google=?,password=NULL').bind(randomBytes(24).toString('hex')).run()
 t.mock.timers.tick(180000)
 await call('setup-link',{})
 t.mock.timers.tick(121000)
 await app.box.work()
 assert.equal(sent,1)
 assert.equal(db.prepare("SELECT state FROM jobs WHERE kind='setup'").bind().first().state,'cancelled')
 await call('setup-link',{},403)
})

test('Brevo rejection leaves no setup proof and never retries the expired Google session',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()})
 let attempts=0
 const {call,db,enroll,app}=await harness(t,{SMTP_HOST:'smtp-relay.brevo.com'},m=>{
  if(m.text.includes('#setup=')){attempts++;throw Object.assign(Error(),{responseCode:525})}
 })
 await enroll()
 db.prepare('UPDATE accounts SET google=?,password=NULL').bind(randomBytes(24).toString('hex')).run()
 await call('setup-link',{})
 await app.box.work()
 assert.equal(db.prepare("SELECT state FROM jobs WHERE kind='setup'").bind().first().state,'dead')
 assert.equal(db.prepare("SELECT count(*) AS n FROM account_links WHERE purpose='setup'").bind().first().n,0)
 t.mock.timers.tick(1800001)
 await app.box.work()
 assert.equal(attempts,1)
})

test('Personal quota uses the signed-in ID and rejects excess before provider access',async t=>{
 const {db,call,enroll,app,sid}=await harness(t,{GROQ_API_KEY:'unreachable'})
 await enroll()
 const actor=app.session(sid()).user.actor
 const add=(id,ms,tokens)=>db.prepare('INSERT INTO admission_events(k,t) VALUES(?,?)').bind('personal:'+digest(id)+':test:'+tokens,Date.now()-ms).run()
 add('other',0,60000)
 assert.equal((await call('personal-usage',{actor:'other'})).windows[0].count,0)
 add(actor,0,6000)
 await call('personal-ask',{question:'Review activity',actor:'other'},429)
 add(actor,3600000,18000)
 add(actor,21600000,36000)
 assert.deepEqual((await call('personal-usage',{})).windows.map(w=>w.used),[6000,24000,60000])
 await call('logout-all',{})
 await call('personal-usage',{},401)
})

test('Personal reports cannot be read by another verified account or scope',async t=>{
 const {db,call,enroll,app,sid,receive}=await harness(t)
 await enroll()
 const {actor,scope}=app.session(sid()).user
 const insert=(id,s)=>db.prepare('INSERT INTO personal_reports VALUES(?,?,?,?,?,?,?,?)').bind(id,actor,s,Date.now(),'test',null,'isolated','[]').run()
 insert('one',scope)
 insert('two','other')
 await call('personal-history',{expectedAccount:'other'},401)
 assert.deepEqual((await call('personal-history',{})).reports.map(r=>r.id),['one'])
 await call('logout-all',{})
 const user={email:'second@example.invalid',password:randomBytes(20).toString('hex'),terms:policies.hash}
 await call('signup',user,202)
 const token=await receive()
 await call('verify',{token,password:user.password})
 await call('login',user)
 assert.deepEqual((await call('personal-history',{actor,scope})).reports,[])
})
