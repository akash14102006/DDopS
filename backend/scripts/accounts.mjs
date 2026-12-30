import {personalAgent} from './personal-agent.mjs'
import {localProviders} from './local-providers.mjs'
import {rankings} from './ranking-cache.mjs'
import {randomUUID} from 'node:crypto'
import {policies} from './policies.mjs'
import {check,address,password,mfa,google} from './credentials.mjs'
import {outbox,digest,secret} from './outbox.mjs'
const day=86400000,minute=60000
const roles=['jury','reviewer','viewer','operator']
const identity=a=>({actor:a.id,scope:a.scope,role:a.role,account:true})
export function accounts(DB,origin,cookie,env=localProviders(),transport){
 const stmt=(q,...p)=>DB.prepare(q).bind(...p)
 const one=(...p)=>stmt(...p).first(),all=(...p)=>stmt(...p).all().results,run=(...p)=>stmt(...p).run().meta.changes
 const tx=DB.transaction,secure=origin.startsWith('https:')?'; Secure':''
 const personal=personalAgent({one,all,run,tx,env})
 const box=outbox({one,all,run,tx,origin,env,transport})
 const otp=mfa(env.DDOPS_MFA_KEY),oidc=google(env,origin)
 run('INSERT OR IGNORE INTO legal_versions VALUES(?,?,?)',policies.hash,policies.version,JSON.stringify(policies))
 const audit=(a,action,result='ok',id=randomUUID())=>run('INSERT INTO security_events(at,actor,scope,action,result,request_id) VALUES(?,?,?,?,?,?)',Date.now(),a?.id||null,a?.scope||null,action,result,id)
 const choice=(id,purpose,value)=>run('INSERT INTO choices VALUES(?,?,?,?,?)',id,purpose,+value,policies.hash,Date.now())
 const accepted=id=>!!one("SELECT 1 FROM choices WHERE actor=? AND purpose='terms' AND hash=? AND value=1",id,policies.hash)
 function current(hash){
  return one("SELECT a.*,s.created AS signed FROM accounts a JOIN account_sessions s ON a.id=s.actor AND a.revision=s.revision WHERE s.digest=? AND s.expires>? AND a.state='active' AND a.verified IS NOT NULL",hash,Date.now())
 }
 function session(hash){
  const a=current(hash)
  if(a&&accepted(a.id)&&(a.role!=='admin'||a.mfa))return {user:identity(a),expires:a.signed+day/3,personal:true}
 }
 function throttle(key,n,period=minute){
  const now=Date.now(),k=digest(key)
  const wait=tx(()=>{
   const r=one('SELECT count(*) n,min(t) first FROM admission_events WHERE k=? AND t>?',k,now-period)
   if(r.n>=n)return Math.ceil((r.first+period-now)/1000)||1
   run('INSERT INTO admission_events VALUES(?,?)',k,now)
  })
  if(wait)throw Object.assign(Error('Request limit reached.'),{status:429,wait})
 }
 function issue(a,prior,res){
  const token=secret(),now=Date.now()
  run('DELETE FROM account_sessions WHERE digest=?',prior)
  run('INSERT INTO account_sessions VALUES(?,?,?,?,?)',digest(token),a.id,now,now+day/3,a.revision)
  res.setHeader('Set-Cookie',cookie+'='+token+'; HttpOnly; Path=/; SameSite=Strict; Max-Age=28800'+secure)
  if(box.mail&&one('SELECT 1 FROM account_notifications WHERE actor=? AND login_email=1',a.id)&&
    !one("SELECT 1 FROM jobs WHERE actor=? AND kind='login' AND created>?",a.id,Date.now()-minute))box.send(a,'login')
  audit(a,'login')
  box.capture(a.id,'login_success')
 }
 function revoke(id){
  rankings.clear()
  run('DELETE FROM account_sessions WHERE actor=?',id)
  run('UPDATE accounts SET revision=revision+1 WHERE id=?',id)
  run("UPDATE ai_runs SET state='cancelled' WHERE actor=? AND state='submitting'",id)
 }
 function create(email,pass,sub,consent){
  const id='u-'+randomUUID(),scope='org-'+randomUUID(),now=Date.now()
  run('INSERT INTO accounts(id,email,password,google,scope,role,state,created,verified,analytics,subject,name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
   id,email,pass,sub,scope,'viewer',sub?'active':'pending',now,sub?now:null,+consent,randomUUID(),'')
  choice(id,'terms',true);choice(id,'analytics',consent)
  const a=one('SELECT * FROM accounts WHERE id=?',id)
  audit(a,'registration')
  if(sub){box.capture(id,'signup_completed');box.capture(id,'email_verified')}
  return a
 }
 function verifyFactor(a,code){
  if(!a.mfa)return
  check(otp&&typeof code==='string','Enter your authenticator or recovery code.',401)
  const step=otp.step(a.id,a.mfa,code)
  check((step&&run('UPDATE accounts SET last_step=? WHERE id=? AND last_step<?',step,a.id,step))||
   run('DELETE FROM recovery WHERE actor=? AND proof=?',a.id,digest(code)),'Invalid or reused code.',401)
 }
 function maintain(){
  const now=Date.now()
  tx(()=>{
   if(env.DDOPS_LEGAL_HOLD!=='1'){
    const closed=all("SELECT id,scope FROM accounts WHERE state='closing' AND scope LIKE 'org-%' AND NOT EXISTS (SELECT 1 FROM jobs WHERE actor=accounts.id AND kind='deletion' AND state IN ('queued','running','retry')) LIMIT 40")
    for(const a of closed){
     run("UPDATE accounts SET state='closed',email=NULL,name=NULL,google=NULL,subject=NULL WHERE id=?",a.id)
     run("UPDATE privacy SET note='',updated=?,status=CASE WHEN kind='deletion' THEN 'profile erased · vendor review pending' ELSE status END WHERE actor=?",now,a.id)
     run("UPDATE jobs SET ref=NULL,state='cancelled' WHERE actor=? AND ref IS NOT NULL",a.id)
     audit(a,'profile_erased')
    }
   }
   run('DELETE FROM runtime_evaluations WHERE at<?',now-30*day)
   for(const t of ['account_sessions','account_links','oidc_states','team_invites'])run('DELETE FROM '+t+' WHERE expires<?',now)
   run('DELETE FROM admission_events WHERE t<?',now-day)
   run("DELETE FROM jobs WHERE created<? AND state NOT IN ('running','retry','queued')",now-7*day)
   run('DELETE FROM product_events WHERE at<?',now-30*day)
   if(env.DDOPS_LEGAL_HOLD!=='1'){
    run('DELETE FROM security_events WHERE at<?',now-90*day)
    run("UPDATE accounts SET email=NULL,password=NULL,name=NULL,state='closed',analytics=0 WHERE state='pending' AND created<?",now-day)
   }
  })
 }
 const generic={message:'If eligible, check your inbox. Links expire after 15 minutes.'}
 async function handle(req,res,url,hash,trace,signals){
  const op=url.pathname.slice('/api/account/'.length),id=randomUUID()
  let a=current(hash),loginFailure,googleFailure
  const respond=(data,status=200)=>res.writeHead(status,{'Content-Type':'application/json','X-Request-ID':id}).end(JSON.stringify(data))
  try{
   check(!url.search||op==='callback')
   if(req.method==='GET'){
    if(op==='policy')return respond({...policies,contact:env.DDOPS_CONTACT||null,mail:box.mail,mailState:box.mailState,google:!!oidc,analytics:box.analytics,mfa:!!otp,
     versions:all('SELECT document FROM legal_versions WHERE hash<>?',policies.hash).map(x=>JSON.parse(x.document))})
    if(op==='callback'){
     googleFailure='provider_unavailable'
     check(oidc)
     googleFailure='state_mismatch'
     const state=req.headers.cookie?.split('; ').find(x=>x.startsWith('oidc='))?.slice(5)
     check(state&&url.searchParams.getAll('state').length===1&&url.searchParams.get('state')===state)
     googleFailure='expired_or_used'
     const row=one('DELETE FROM oidc_states WHERE state=? AND expires>? RETURNING *',digest(state),Date.now())
     check(row&&row.terms===policies.hash)
     googleFailure=url.searchParams.has('error')?'provider_denied':'provider_validation'
     const user=await oidc.finish(url,row,state)
     googleFailure='account_lookup'
     tx(()=>{
      a=one('SELECT * FROM accounts WHERE google=?',user.sub)
      if(!a){
       googleFailure='existing_email'
       check(!one('SELECT 1 FROM accounts WHERE email=?',user.email),'Sign in with the existing account first.',409)
       googleFailure='registration'
       a=create(user.email,null,user.sub,false)
      }
      googleFailure=a.mfa||a.role==='admin'?'password_factor_required':'identity_mismatch'
      check(a.state==='active'&&!a.mfa&&a.role!=='admin'&&a.email===user.email)
      googleFailure='session_creation'
      if(!accepted(a.id))choice(a.id,'terms',true)
      issue(a,hash,res)
     })
     if(env.DDOPS_CATALYST==='1')console.info(JSON.stringify({event:'login.success',method:'google',request:id,workspace:a.scope.startsWith('org-')?'personal':'shared'}))
     return res.writeHead(303,{Location:'/'}).end()
    }
    check(a,'Sign in again.',401)
    if(op==='jury'){
     check(a.role==='jury'&&a.scope==='local'&&accepted(a.id))
     const records=all(`SELECT created,state FROM ai_runs
      WHERE kind='auto' AND actor='system'
      AND state IN ('complete','evidence_only','failed','awaiting_review','reject','approve','send_back','cancelled')
      ORDER BY created DESC,id DESC LIMIT 50`)
     return respond({records})
    }
    if(op==='me'){
     const profile={accountId:a.id,loginEmail:!!one('SELECT 1 FROM account_notifications WHERE actor=? AND login_email=1',a.id),personalWorkspace:a.scope.startsWith('org-'),name:a.name,email:a.email,role:a.role,mfa:!!a.mfa,consent:!!a.analytics,terms:accepted(a.id),password:!!a.password,google:!!a.google,
      sessions:all('SELECT created,expires,digest=? AS current FROM account_sessions WHERE actor=? AND expires>? ORDER BY created DESC',hash,a.id,Date.now()),
      choices:all('SELECT purpose,value,hash,at FROM choices WHERE actor=? ORDER BY at DESC LIMIT 50',a.id),
      requests:all('SELECT id,kind,status,created FROM privacy WHERE actor=? ORDER BY created DESC LIMIT 50',a.id),
      access:one("SELECT state,updated FROM workspace_requests WHERE actor=?",a.id)||null,
      invitations:all('SELECT scope,role FROM team_invites WHERE email=? AND expires>?',a.email,Date.now()),
      events:all('SELECT action,result,at FROM security_events WHERE actor=? ORDER BY seq DESC LIMIT 25',a.id)}
     return respond(profile)
    }
    check(a.role==='admin'&&a.mfa&&accepted(a.id))
    if(op==='operations')return respond(operations(a))
    check(false)
   }
   check(req.method==='POST'&&req.headers.origin===origin&&req.headers['x-ddops']==='console'&&req.headers['content-type']?.split(';')[0]==='application/json')
   throttle('source:'+req.socket.remoteAddress,80)
   let raw='',size=0
   for await(const chunk of req){size+=chunk.length;check(size<=8192,'Body too large',413);raw+=chunk.toString('latin1')}
   let b
   try{b=JSON.parse(Buffer.from(raw,'latin1').toString())}catch{}
   check(b&&typeof b==='object'&&!Array.isArray(b),'Invalid request',400)
   const terms=()=>check(b.terms===policies.hash,'Review and accept the current Terms.',409)
   if(op==='google'){
    terms();check(oidc,'Google is not configured.',503)
    const state=secret(),verifier=secret(),nonce=secret()
    const location=await oidc.begin(state,verifier,nonce)
    run('INSERT INTO oidc_states VALUES(?,?,?,?,?)',digest(state),verifier,nonce,Date.now()+5*minute,policies.hash)
    res.setHeader('Set-Cookie','oidc='+state+'; Path=/api/account/callback; Max-Age=300; HttpOnly; SameSite=Lax'+secure)
    return respond({location})
   }
   if(['signup','resend','forgot','login'].includes(op)){
    const email=address(b.email)
    throttle(op+':'+email,op==='login'?6:2)
    if(op==='login'){
     const u=one('SELECT * FROM accounts WHERE email=?',email)
     const ok=await password(b.password,u?.password||null)
     tx(()=>{
      // Keep the public failure identical. Only the server records the failed check.
      const live=u&&one("SELECT * FROM accounts WHERE id=?",u.id)
      loginFailure=!u?'account_absent':
       !live||live.revision!==u.revision||live.password!==u.password?'account_changed':
       live.state==='pending'||!live.verified?'verification_required':
       live.state!=='active'?'inactive':
       live.google&&!live.password?'google_only':
       !ok?'password_mismatch':null
      check(!loginFailure,'Sign-in failed. Check your credentials and verification.',401)
      loginFailure='factor_rejected'
      verifyFactor(live,b.code)
      loginFailure='administrator_factor_required'
      check(live.role!=='admin'||live.mfa)
      loginFailure=null
      issue(live,hash,res)
     })
     if(env.DDOPS_CATALYST==='1')console.info(JSON.stringify({event:'login.success',method:'password',request:id,workspace:u.scope.startsWith('org-')?'personal':'shared'}))
     return respond({ok:true,terms:accepted(u.id)})
    }
    check(box.mail,'Email service is not configured.',503)
    if(op==='signup'){terms();check(typeof b.password==='string','Choose a password.',422)}
    const pass=op==='signup'?await password(b.password):null
    const kind=op==='forgot'?'reset':'verify'
    const outcome=tx(()=>{
     let u=one('SELECT * FROM accounts WHERE email=?',email)
     if(pass&&!u)u=create(email,pass,null,b.analytics===true&&box.analytics)
     if(!u)return {state:'account_absent'}
     if(one('SELECT 1 FROM jobs WHERE actor=? AND kind=? AND created>?',u.id,kind,Date.now()-minute))return {state:'cooldown'}
     if(kind==='verify'&&u.state!=='pending')return {state:'not_pending'}
     if(kind==='reset'){
      if(u.state!=='active'||!u.verified)return {state:'not_verified'}
      if(!u.password)return {state:'no_password'}
     }
     const job=box.send(u,kind)
     return job?{state:'queued',job:digest(job).slice(0,24)}:{state:'already_running'}
    })
    // Keep account eligibility out of responses and telemetry shared with investigators.
    if(env.DDOPS_CATALYST==='1')console.info(JSON.stringify({event:'account_mail_request',request:id,kind,...outcome}))
    return respond(generic,202)
   }
   if(['verify','reset','email'].includes(op)){
    check(typeof b.token==='string'&&b.token.length===43,'Invalid link.',400)
    const proof=digest(b.token)
    if(op==='verify'){
     const pending=one("SELECT password FROM accounts a JOIN account_links l ON l.actor=a.id WHERE l.proof=? AND l.purpose='verify' AND l.expires>?",proof,Date.now())
     check(pending,'Expired or already used link.',410)
     check(await password(b.password,pending.password),'Use the original signup password.',401)
    }
    if(op!=='verify')check(one('SELECT 1 FROM account_links WHERE proof=? AND purpose=? AND expires>?',proof,op,Date.now()),'Expired or already used link.',410)
    const pass=op==='reset'?await password(b.password):null
    tx(()=>{
     const link=one('DELETE FROM account_links WHERE proof=? AND purpose=? AND expires>? RETURNING *',proof,op,Date.now())
     check(link,'Expired or already used link.',410)
     const u=one('SELECT * FROM accounts WHERE id=?',link.actor)
     if(op==='verify'){
      check(u.state==='pending'&&u.email===link.target)
      run("UPDATE accounts SET verified=?,state='active' WHERE id=?",Date.now(),u.id)
      box.capture(u.id,'signup_completed');box.capture(u.id,'email_verified')
     }else{
      check(u.state==='active')
      if(pass){
       check(u.email===link.target)
       run('UPDATE accounts SET password=? WHERE id=?',pass,u.id)
       box.capture(u.id,'reset_completed')
      }else{
       check(!one('SELECT 1 FROM accounts WHERE email=?',link.target),'Email unavailable.',409)
       run('UPDATE accounts SET email=?,verified=? WHERE id=?',link.target,Date.now(),u.id)
      }
      revoke(u.id)
      run('DELETE FROM account_links WHERE actor=?',u.id)
      box.send(u,'changed')
     }
     audit(u,op)
    })
    return respond({message:'Confirmed. Sign in to continue.'})
   }
   check(a,'Sign in again.',401)
   a=current(hash)
   check(a,'Sign in again.',401)
   if(op==='terms'){terms();tx(()=>{if(!accepted(a.id))choice(a.id,'terms',true)});return respond({ok:true})}
   check(accepted(a.id),'Accept current terms.',409)
   if(op==='personal-signals')throttle('signal:'+a.id,15)
   else throttle('account:'+a.id,30)
   if(['personal-usage','personal-ask','personal-history','personal-signals'].includes(op)){
    const valid=()=>{const u=current(hash);return u?.id===a.id&&u.scope===a.scope&&u.scope.startsWith('org-')&&u.role==='viewer'&&accepted(u.id)}
    check(valid())
    check(b.expectedAccount===undefined||b.expectedAccount===a.id,'Account changed. Reload the workspace.',401)
    if(op==='personal-signals'){
     check(!!signals,'Monitoring unavailable.',409)
     const data=await signals.snapshot(a)
     check(valid(),'Sign in again.',401)
     return respond(data)
    }
    signals?.note(a,op,trace)
    if(op==='personal-history')return respond({usage:b.includeUsage===true?personal.usage(a):undefined,reports:all('SELECT id,created,model,tokens,answer,evidence FROM personal_reports WHERE actor=? AND scope=? ORDER BY created DESC LIMIT 50',a.id,a.scope)})
    if(op==='personal-usage')return respond(personal.usage(a))
    if(b.stream!==true)return respond(await personal.ask(a,b.question,valid,b,trace,signals))
    const emit=packet=>{
     if(res.destroyed||res.writableEnded)return
     if(!res.headersSent)res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no','X-Request-ID':id})
     res.write(JSON.stringify(packet)+'\n')
    }
    try{
     const report=await personal.ask(a,b.question,valid,b,trace,signals,event=>emit({event}))
     if(valid())emit({report})
     else emit({error:'Session expired.'})
    }catch(err){
     if(!res.headersSent)throw err
     audit(a,op,'denied',id)
     emit({error:err.status?err.message:'Investigation failed. Retry from the workspace.'})
    }
    return res.end()
   }
   if(op==='set-password'){
    // Only a fresh Google-only session can add its first local credential.
    const eligible=u=>u?.google&&!u.password&&!u.mfa&&u.role==='viewer'&&u.verified&&
      u.scope.startsWith('org-')&&Date.now()-u.signed<5*minute&&accepted(u.id)
    check(eligible(a),'Sign in with Google again and request a new setup link.',403)
    throttle('reauth:'+a.id,5)
    check(typeof b.token==='string'&&b.token.length===43,'Invalid setup link.',400)
    const proof=digest(hash+':'+b.token)
    const matches=()=>one("SELECT 1 FROM account_links WHERE actor=? AND purpose='setup' AND target=? AND proof=? AND expires>?",a.id,a.email,proof,Date.now())
    check(matches(),'Expired or already used setup link.',410)
    const pass=await password(b.password)
    tx(()=>{
     const fresh=current(hash)
     check(eligible(fresh)&&fresh.id===a.id&&fresh.google===a.google&&fresh.email===a.email&&matches())
     run('UPDATE accounts SET password=?,pending_mfa=NULL WHERE id=?',pass,a.id)
     revoke(a.id)
     run('DELETE FROM account_links WHERE actor=?',a.id)
     box.send(a,'changed')
     audit(a,op)
    })
    return respond({logout:true})
   }
   if(op==='password'){
    throttle('reauth:'+a.id,5)
    check(a.password&&await password(b.current,a.password),'Incorrect current password.',401)
    const pass=await password(b.password)
    tx(()=>{
     check(current(hash)?.password===a.password)
     verifyFactor(a,b.code)
     run('UPDATE accounts SET password=? WHERE id=?',pass,a.id)
     revoke(a.id)
     run('DELETE FROM account_links WHERE actor=?',a.id)
     box.send(a,'changed');audit(a,op)
    })
    return respond({logout:true})
   }
   let setupJob
   if(op==='setup-link'){
    check(a.google&&!a.password&&!a.mfa&&a.role==='viewer'&&a.scope.startsWith('org-'))
    check(Date.now()-a.signed<4*minute,'Sign in with Google again before requesting a setup link.',403)
    throttleMail(a)
    throttle('setup-check:'+a.id,3)
    check(box.mail&&otp,'Email unavailable. Retry after signing in again when service resumes.',409)
    await box.verifyMail()
   }
   const answer=tx(()=>{
    a=current(hash)
    check(a&&accepted(a.id),'Session ended',401)
    if(op==='request-access'||op==='cancel-access'){
     check(a.role==='viewer'&&a.scope.startsWith('org-')&&a.verified)
     const now=Date.now()
     if(op==='request-access'){
      check(!one('SELECT 1 FROM team_invites WHERE email=? AND expires>?',a.email,now),'Accept your invitation instead.',409)
      check(run("INSERT INTO workspace_requests VALUES(?,'local',?,'pending',?) ON CONFLICT(actor) DO UPDATE SET state='pending',requested=excluded.requested,updated=excluded.updated WHERE workspace_requests.state='declined' AND workspace_requests.updated<?",a.id,now,now,now-day),'Request already submitted or recently declined. Try again after 24 hours.',409)
     }else check(run("DELETE FROM workspace_requests WHERE actor=? AND state='pending'",a.id),'No pending request.',409)
    }else if(op==='profile'){
     check(typeof b.name==='string'&&b.name.trim().length>0&&b.name.length<=64&&!/[<>]/.test(b.name),'Enter a display name.',422)
     run('UPDATE accounts SET name=? WHERE id=?',b.name.trim(),a.id)
    }else if(op==='notifications'){
     check(typeof b.value==='boolean'&&(!b.value||box.mail),'Email delivery is unavailable. Contact your administrator.',409)
     run('INSERT INTO account_notifications(actor,login_email) VALUES(?,?) ON CONFLICT(actor) DO UPDATE SET login_email=excluded.login_email',a.id,+b.value)
     if(!b.value)run("UPDATE jobs SET state='cancelled',ref=NULL WHERE actor=? AND kind='login' AND state IN ('queued','retry')",a.id)
    }else if(op==='consent'){
     check(typeof b.value==='boolean'&&(!b.value||box.analytics))
     if(!!a.analytics!==b.value){
      run('UPDATE accounts SET analytics=?,subject=? WHERE id=?',+b.value,randomUUID(),a.id)
      choice(a.id,'analytics',b.value)
      if(!b.value)box.withdraw(a)
     }
    }else if(op==='logout-all'){
     revoke(a.id);audit(a,op);return {logout:true}
    }else if(op==='request'){
     check(['correction','grievance','vendor erasure'].includes(b.kind)&&typeof b.note==='string'&&b.note.length<=300)
     if(b.kind==='vendor erasure'){
      box.withdraw(a)
      if(a.analytics)choice(a.id,'analytics',false)
      run('UPDATE accounts SET analytics=0,subject=? WHERE id=?',randomUUID(),a.id)
     }
     run("INSERT OR IGNORE INTO privacy VALUES(?,?,?,?,'open',?,?)",randomUUID(),a.id,b.kind,b.note,Date.now(),Date.now())
    }else{
     check(Date.now()-a.signed<5*minute,'Sign in again within five minutes.',401)
     if(op==='export'){
      audit(a,op)
      res.setHeader('Content-Disposition','attachment; filename="ddops-account.json"')
      return {email:a.email,name:a.name,created:a.created,role:a.role,choices:all('SELECT * FROM choices WHERE actor=?',a.id),
       requests:all('SELECT * FROM privacy WHERE actor=?',a.id),security:all('SELECT action,result,at FROM security_events WHERE actor=?',a.id),
       personalReports:all('SELECT created,model,tokens,answer,evidence FROM personal_reports WHERE actor=? AND scope=?',a.id,a.scope),
       chats:all('SELECT id,question,created,state FROM ai_runs WHERE actor=?',a.id),
       events:all('SELECT event,at FROM product_events WHERE actor=?',a.id)}
     }else if(op==='setup-link'){
      check(a.google&&!a.password&&!a.mfa&&a.role==='viewer'&&a.scope.startsWith('org-'))
      check(box.mail&&otp,'Email and authenticator services must be available.',409)
      throttleMail(a)
      check(Date.now()-a.signed<4*minute,'Sign in with Google again before requesting a setup link.',403)
      setupJob=box.send(a,'setup',digest(hash+':'+a.email))
      check(setupJob,'Setup email already in progress.',409)
     }else if(op==='change-email'){
      check(box.mail&&!a.google,'Email change unavailable.',409)
      throttleMail(a)
      box.send(a,'email',address(b.email))
     }else if(op==='mfa'){
      check(otp&&!a.mfa&&a.password)
      const {seed,box:sealed}=otp.create(a.id)
      run('UPDATE accounts SET pending_mfa=? WHERE id=?',sealed,a.id)
      return {seed}
     }else if(op==='confirm-mfa'){
      check(otp&&a.pending_mfa&&!a.mfa&&typeof b.code==='string')
      const step=otp.step(a.id,a.pending_mfa,b.code)
      check(step,'Invalid authenticator code.',422)
      run('UPDATE accounts SET mfa=pending_mfa,pending_mfa=NULL,last_step=? WHERE id=?',step,a.id)
      const codes=Array.from({length:8},()=>secret().slice(0,18))
      for(const c of codes)run('INSERT INTO recovery VALUES(?,?)',a.id,digest(c))
      revoke(a.id);audit(a,op)
      return {codes}
     }else if(op==='delete'){
      check(b.confirm==='DELETE','Type DELETE to confirm.',422)
      check(a.role!=='admin'||one("SELECT 1 FROM accounts WHERE scope=? AND id<>? AND role='admin' AND state='active'",a.scope,a.id),'Transfer administrator access first.',409)
      revoke(a.id);box.withdraw(a)
      run('DELETE FROM account_notifications WHERE actor=?',a.id)
      if(env.DDOPS_LEGAL_HOLD!=='1')run('DELETE FROM personal_reports WHERE actor=?',a.id)
      run("UPDATE accounts SET state='closing',analytics=0,password=NULL,pending_mfa=NULL,mfa=NULL WHERE id=?",a.id)
      run('DELETE FROM recovery WHERE actor=?',a.id)
      run('DELETE FROM account_links WHERE actor=?',a.id)
      run('DELETE FROM workspace_requests WHERE actor=?',a.id)
      run('DELETE FROM team_invites WHERE issuer=? OR email=?',a.id,a.email)
      run("INSERT INTO privacy VALUES(?,?,'deletion','','open',?,?)",randomUUID(),a.id,Date.now(),Date.now())
      box.send(a,'deletion');audit(a,op)
      return {logout:true}
     }else if(op==='join'){
      run('DELETE FROM workspace_requests WHERE actor=?',a.id)
      const invite=one("DELETE FROM team_invites WHERE email=? AND scope=? AND expires>? RETURNING *",a.email,b.scope,Date.now())
      check(invite&&roles.includes(invite.role)&&a.role==='viewer'&&a.scope.startsWith('org-')&&one("SELECT 1 FROM accounts WHERE id=? AND role='admin' AND state='active' AND mfa IS NOT NULL AND scope=?",invite.issuer,invite.scope))
      revoke(a.id);box.withdraw(a)
      run('UPDATE accounts SET scope=?,role=?,analytics=0,subject=? WHERE id=?',invite.scope,invite.role,randomUUID(),a.id)
      audit(a,op);return {logout:true}
     }else{
      check(a.role==='admin'&&a.mfa)
      manage(a,op,b)
     }
    }
    audit(a,op)
    return {ok:true}
   })
   if(setupJob&&env.DDOPS_CATALYST==='1')console.info(JSON.stringify({event:'account_mail_request',request:id,kind:'setup',state:'queued',job:digest(setupJob).slice(0,24)}))
   return respond(answer)
  }catch(e){
   const status=Number.isInteger(e.status)&&e.status>=400&&e.status<500?e.status:503
   audit(a,/^[a-z-]{1,24}$/.test(op)?op:'account','denied',id)
   if(op==='login'&&loginFailure&&[401,403].includes(status)&&env.DDOPS_CATALYST==='1'){
    console.warn(JSON.stringify({event:'password_login_denied',request:id,reason:loginFailure}))
   }
   if(status===429)res.setHeader('Retry-After',e.wait||5)
   if(op==='callback'){
    if(env.DDOPS_CATALYST==='1')console.warn(JSON.stringify({event:'google_login_denied',request:id,reason:googleFailure||'invalid_request'}))
    return res.writeHead(303,{Location:'/#google-error='+id}).end()
   }
   return respond({error:status===503?'Service unavailable. Check configuration.':e.message},status)
  }
 }
 function throttleMail(a){
  check(!one("SELECT 1 FROM jobs WHERE actor=? AND kind IN ('email','invite','setup') AND created>?",a.id,Date.now()-minute),'Wait a minute before sending.',429)
 }
 function manage(a,op,b){
  if(op==='invalidate'){rankings.clear();return}
  if(op==='approve-access'||op==='decline-access'){
   check(a.scope==='local'&&typeof b.actor==='string')
   const member=one("SELECT id,email FROM accounts WHERE id=? AND state='active' AND verified IS NOT NULL AND role='viewer' AND scope LIKE 'org-%'",b.actor)
   check(member&&accepted(member.id),'Account no longer available.',409)
   if(op==='decline-access'){
    check(run("UPDATE workspace_requests SET state='declined',updated=? WHERE actor=? AND scope=? AND state='pending'",Date.now(),member.id,a.scope),'Request closed.',409)
    audit({id:member.id,scope:a.scope},'access_declined')
    return
   }
   check(['reviewer','jury','viewer','operator'].includes(b.role))
   check(run("DELETE FROM workspace_requests WHERE actor=? AND scope=? AND state='pending'",member.id,a.scope),'Request closed.',409)
   manage(a,'invite',{role:b.role,email:member.email})
   audit({id:member.id,scope:a.scope},'access_invited')
   return
  }
  if(op==='invite'){
   check(box.mail&&roles.includes(b.role))
   throttleMail(a)
   const email=address(b.email)
   check(!one('SELECT 1 FROM team_invites WHERE email=?',email),'Invitation pending',409)
   run('DELETE FROM workspace_requests WHERE scope=? AND actor IN (SELECT id FROM accounts WHERE email=?)',a.scope,email)
   run('INSERT INTO team_invites VALUES(?,?,?,?,?)',email,a.scope,b.role,a.id,Date.now()+day)
   box.send(a,'invite',email)
  }else if(op==='remove'){
   check(run("UPDATE accounts SET scope=?,role='viewer',analytics=0,subject=? WHERE id=? AND scope=? AND state='active' AND role<>'admin'",'org-'+randomUUID(),randomUUID(),b.actor,a.scope))
   revoke(b.actor);box.withdraw({id:b.actor})
   audit({id:b.actor,scope:a.scope},'membership_removed')
  }else if(op==='resolve'){
   const r=one("SELECT p.* FROM privacy p JOIN accounts a ON p.actor=a.id WHERE p.id=? AND p.status='open' AND a.scope=?",b.id,a.scope)
   check(r)
   if(r.kind==='vendor erasure')check(!one('SELECT 1 FROM analytics_erasure WHERE actor=? AND requested IS NOT NULL AND confirmed IS NULL',r.actor),'Vendor receipt required.',409)
   if(r.kind==='deletion'){
    check(env.DDOPS_LEGAL_HOLD!=='1'&&!one("SELECT 1 FROM ai_runs WHERE actor=? AND state IN ('queued','running','submitting')",r.actor),'Active work or legal hold.',409)
    run("UPDATE accounts SET email=NULL,name=NULL,google=NULL,subject=NULL,state='closed' WHERE id=? AND state='closing'",r.actor)
    run("UPDATE jobs SET ref=NULL,state='cancelled' WHERE actor=? AND ref IS NOT NULL",r.actor)
    run("UPDATE privacy SET note='' WHERE actor=?",r.actor)
   }
   run('UPDATE privacy SET status=?,updated=? WHERE id=?',r.kind==='deletion'?'profile erased · records and vendors pending':'reviewed',Date.now(),r.id)
  }else check(false)
 }
 function operations(a){
  const now=Date.now()
  return {evaluation:all('SELECT category,count(*) cases,sum(passed) passed,round(avg(latency_ms),3) mean_ms,at FROM runtime_evaluations WHERE at=(SELECT max(at) FROM runtime_evaluations) GROUP BY category,at ORDER BY category'),cache:rankings.stats(),memory_mb:Math.round(process.memoryUsage().rss/1048576),worker:box.health(),jobs:all('SELECT kind,state,count(*) count,max(attempt) attempts,min(created) oldest FROM jobs WHERE scope=? GROUP BY kind,state',a.scope),
   erasures:one('SELECT count(*) pending,min(requested) oldest FROM analytics_erasure WHERE scope=? AND requested IS NOT NULL AND confirmed IS NULL',a.scope),
   access:all("SELECT a.id,a.email,r.requested FROM workspace_requests r JOIN accounts a ON a.id=r.actor WHERE r.scope=? AND r.state='pending' AND a.state='active' AND a.verified IS NOT NULL AND a.role='viewer' AND a.scope LIKE 'org-%' ORDER BY r.requested LIMIT 100",a.scope),
   team:all('SELECT id,name,role,state FROM accounts WHERE scope=? LIMIT 100',a.scope),
   requests:all("SELECT p.id,p.kind,p.note,p.status,p.created FROM privacy p JOIN accounts a ON p.actor=a.id WHERE a.scope=? ORDER BY p.created DESC LIMIT 50",a.scope),
   security:all('SELECT at,actor,action,result,request_id FROM security_events WHERE scope=? ORDER BY seq DESC LIMIT 80',a.scope),
   funnel:all('SELECT event,count(*) events,count(distinct subject) users,count(accepted) accepted,max(at) latest FROM product_events WHERE scope=? AND at>? GROUP BY event',a.scope,now-7*day),
   activity:one('SELECT count(distinct CASE WHEN at>? THEN subject END) daily,count(distinct subject) weekly FROM product_events WHERE scope=? AND at>?',now-day,a.scope,now-7*day),
   queue:all('SELECT state,count(*) count,min(created) oldest FROM ai_runs WHERE actor IN (SELECT id FROM accounts WHERE scope=?) GROUP BY state',a.scope)}
 }
 return {handle,session,maintain,box,throttle,logout(hash){
  const a=current(hash)
  run('DELETE FROM account_sessions WHERE digest=?',hash)
  if(a)audit(a,'logout')
 }}
}
