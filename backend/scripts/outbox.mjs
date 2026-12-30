import {queueErasure} from './erasure.mjs'
import nodemailer from 'nodemailer'
import {randomBytes,randomUUID,createHash} from 'node:crypto'
export const digest=s=>createHash('sha256').update(s).digest('hex')
export const secret=()=>randomBytes(32).toString('base64url')
const mailTitles={setup:'Add your DDopS password',login:'New sign-in to your account',verify:'Verify your email',reset:'Reset your password',email:'Confirm your new email',changed:'Your account security changed',deletion:'Your account deletion request',invite:'Join a DDopS workspace'}
const catalog=new Set(['signup_completed','login_success','email_verified','reset_completed','investigation_started','investigation_completed','investigation_failed','agent_run_started','agent_run_completed','tool_call_outcome','report_generated','feature_used'])
const minute=60000
export function outbox({one,all,run,tx,origin,env,transport}){
 const mail=transport||(env.SMTP_HOST&&env.SMTP_USER&&env.SMTP_PASSWORD&&env.SMTP_FROM&&env.DDOPS_MAIL_APPROVED==='1'?
  nodemailer.createTransport({host:env.SMTP_HOST,port:Number(env.SMTP_PORT||465),secure:env.SMTP_TLS==='implicit'||Number(env.SMTP_PORT||465)===465,requireTLS:true,
   auth:{user:env.SMTP_USER,pass:env.SMTP_PASSWORD},connectionTimeout:8000,greetingTimeout:8000,socketTimeout:12000,
   disableFileAccess:true,disableUrlAccess:true,tls:{minVersion:'TLSv1.2'}}):null)
 let mailState=mail?'checking':'unconfigured'
 const available=()=>mailState==='ready'
 function mailFailure(e){
  if(e.responseCode===525&&env.SMTP_HOST==='smtp-relay.brevo.com')return 'ip_blocked'
  return e.code==='EAUTH'?'authentication_failed':'unavailable'
 }
 let check,lastCheck=null,lastBlock=null,nextCheck=null,blocks=0,unavailable=0
 function record(state,error){
  mailState=state
  lastCheck={at:Date.now(),state,code:Number.isInteger(error?.responseCode)?error.responseCode:null}
  if(env.DDOPS_CATALYST==='1'&&state!=='checking')console.info(JSON.stringify({event:'smtp.connection',state,code:lastCheck.code}))
  nextCheck=null
  if(state==='ip_blocked'){
   lastBlock=lastCheck
   nextCheck=lastCheck.at+minute*Math.min(360,30*2**Math.min(4,blocks++))
  }else if(state==='unavailable'&&(!error?.responseCode||error.responseCode<500)){
   nextCheck=lastCheck.at+minute*Math.min(30,2**Math.min(5,unavailable++))
  }else if(state==='ready'){
   blocks=0
   unavailable=0
  }
 }
 function verifyMail(){
  if(!mail)return
  if(!check)check=Promise.resolve().then(()=>mail.verify())
   .then(ok=>record(ok?'ready':'unavailable'),e=>record(mailFailure(e),e))
   .finally(()=>{check=null})
  return check
 }
 const analytics=env.DDOPS_ANALYTICS_APPROVED==='1'&&['https://us.i.posthog.com','https://eu.i.posthog.com'].includes(env.POSTHOG_HOST)&&!!env.POSTHOG_PROJECT_TOKEN
 function add(a,kind,ref,id=randomUUID()){
  const now=Date.now()
  run("INSERT OR IGNORE INTO jobs(id,actor,scope,kind,ref,created,state,due) VALUES(?,?,?,?,?,?,'queued',?)",id,a.id,a.scope,kind,ref,now,now)
  return id
 }
 function send(a,kind,to=a.email){
  if(!mail)return
  if(['verify','reset','email','setup'].includes(kind)){
   if(one("SELECT 1 FROM jobs WHERE actor=? AND kind=? AND state='running'",a.id,kind))return
   run('DELETE FROM account_links WHERE actor=? AND purpose=?',a.id,kind)
   run("UPDATE jobs SET state='cancelled',ref=NULL WHERE actor=? AND kind=? AND state IN ('queued','retry')",a.id,kind)
  }
  return add(a,kind,to)
 }
 function capture(actor,event,key=randomUUID()){
  if(!analytics||!catalog.has(event))return
  const a=one("SELECT * FROM accounts WHERE id=? AND analytics=1 AND state='active'",actor)
  if(!a)return
  const id=digest([actor,event,key].join(':')).slice(0,32).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5')
  if(run('INSERT OR IGNORE INTO product_events VALUES(?,?,?,?,?,?,NULL)',id,a.id,a.scope,a.subject,event,Date.now()))add(a,'analytics',null,id)
 }
 function withdraw(a){queueErasure(run,a.id)}
 const circuit=new Map()
 let working=false,last=0
 function claim(){
  const now=Date.now()
  run("UPDATE jobs SET state=CASE WHEN kind='analytics' AND attempt<4 THEN 'retry' ELSE 'dead' END,reason='lease expired',lease=NULL WHERE state='running' AND expires<?",now)
  run("UPDATE jobs SET state='cancelled',finished=?,ref=NULL WHERE kind='setup' AND state IN ('queued','retry') AND created<=?",now,now-5*minute)
  const enabled=type=>Number((circuit.get(type)?.until||0)<=now)
  const j=one(`SELECT * FROM jobs WHERE state IN ('queued','retry') AND due<=?
   AND (CASE WHEN kind='analytics' THEN CAST(? AS INTEGER) ELSE CAST(? AS INTEGER) END)=1 ORDER BY kind='analytics',due LIMIT 1`,
   now,enabled('analytics'),available()?enabled('mail'):0)
  if(!j)return
  j.lease=secret()
  run("UPDATE jobs SET state='running',lease=?,attempt=attempt+1,expires=? WHERE id=?",j.lease,now+minute,j.id)
  return j
 }
 async function work(){
  if(working)return
  working=true
  try{
   last=Date.now()
   if(nextCheck!==null&&last>=nextCheck)await verifyMail()
   const j=tx(claim)
   if(!j)return
   const type=j.kind==='analytics'?'analytics':'mail'
   const finish=(state,reason=null,due=0,code=null)=>{
    const changed=run("UPDATE jobs SET state=?,reason=?,due=?,finished=?,lease=NULL,ref=CASE WHEN ?='retry' THEN ref ELSE NULL END WHERE id=? AND lease=?",state,reason,due,Date.now(),state,j.id,j.lease)
    if(changed&&env.DDOPS_CATALYST==='1'&&['verify','reset','setup'].includes(j.kind)){
     // SMTP acceptance is not delivery. Never record the message, recipient, link or provider text.
     console.info(JSON.stringify({event:'account_mail_attempt',job:digest(j.id).slice(0,24),kind:j.kind,state,
      attempt:j.attempt+1,smtp:Number.isInteger(code)&&code>=400&&code<=599?code:null}))
    }
   }
   const a=one('SELECT * FROM accounts WHERE id=? AND scope=?',j.actor,j.scope)
   if(!a||Date.now()-j.created>3600000||(['closing','closed'].includes(a.state)&&j.kind!=='deletion'))return finish('cancelled')
   let setupProof
   try{
    if(type==='analytics'){
     const e=one('SELECT * FROM product_events WHERE id=? AND subject=?',j.id,a.subject)
     if(!analytics||!a.analytics||!e)return finish('cancelled')
     run('INSERT OR IGNORE INTO analytics_erasure(id,actor,scope,subject,attempted) VALUES(?,?,?,?,?)',randomUUID(),a.id,a.scope,a.subject,Date.now())
     const response=await fetch(env.POSTHOG_HOST+'/i/v0/e/',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{'content-type':'application/json'},body:JSON.stringify({api_key:env.POSTHOG_PROJECT_TOKEN,event:e.event,uuid:j.id,timestamp:new Date(e.at).toISOString(),
       properties:{distinct_id:a.subject,$geoip_disable:true,$process_person_profile:false,schema:1}})})
     if(!response.ok)throw Object.assign(Error(),{retry:response.status===429||response.status>=500,seconds:Number(response.headers.get('Retry-After'))})
     run('UPDATE product_events SET accepted=? WHERE id=?',Date.now(),j.id)
    }else{
     let session
     if(j.kind==='setup'){
      session=all('SELECT digest,created FROM account_sessions WHERE actor=? AND revision=? AND expires>? AND created>?',a.id,a.revision,Date.now(),Date.now()-5*minute)
       .find(s=>digest(s.digest+':'+a.email)===j.ref)
      if(!session||!a.google||a.password||a.mfa||a.role!=='viewer'||!a.scope.startsWith('org-')||a.state!=='active')return finish('cancelled')
     }
     if(j.kind==='login'&&(a.email!==j.ref||!one('SELECT 1 FROM account_notifications WHERE actor=? AND login_email=1',a.id)))return finish('cancelled')
     if(j.kind==='invite'&&!one("SELECT 1 FROM team_invites WHERE email=? AND issuer=? AND scope=? AND expires>?",j.ref,j.actor,j.scope,Date.now()))return finish('cancelled')
     if(j.kind==='reset'&&(!a.password||a.email!==j.ref)||j.kind==='verify'&&a.state!=='pending')return finish('cancelled')
     if(!mail||!mailTitles[j.kind])return finish('dead','mail unavailable')
     let text='If you did not request this, contact your workspace administrator.'
     if(['verify','reset','email','setup'].includes(j.kind)){
      const token=secret()
      if(session)setupProof=digest(session.digest+':'+token)
      run('INSERT OR REPLACE INTO account_links VALUES(?,?,?,?,?)',setupProof||digest(token),a.id,j.kind,session?a.email:j.ref,session?session.created+5*minute:Date.now()+15*minute)
      text=origin+'/#'+j.kind+'='+token+'\n\n'+(j.kind==='setup'?'Use the browser signed in to DDopS within five minutes of sign-in. ':'Expires in 15 minutes. ')+text
     }
     if(j.kind==='invite')text='Register or sign in to review your invitation at '+origin+'/'
     const subject='DDopS AI · '+mailTitles[j.kind]
     const result=await mail.sendMail({from:env.SMTP_FROM,to:session?a.email:j.ref,subject,text,messageId:'<'+j.id+'@ddops.local>',
      html:'<h2>'+subject+'</h2><p>'+text.replace(/(https?:\/\/\S+)/,'<a href="$1">Open DDopS</a>').replaceAll('\n','<br>')+'</p>'})
     if(!result.accepted?.length)throw Error()
    }
    finish('accepted')
    circuit.delete(type)
   }catch(e){
    if(setupProof)run("DELETE FROM account_links WHERE actor=? AND purpose='setup' AND proof=?",a.id,setupProof)
    if(type==='mail'&&(e.code==='EAUTH'||e.responseCode===525))record(mailFailure(e),e)
    if(type==='mail'&&mailState==='ip_blocked'&&e.responseCode===525){
     // Brevo rejected the submission before acceptance. Wait for SMTP to verify again.
     const deadline=j.created+(j.kind==='setup'?5:60)*minute
     const canRetry=j.attempt<3&&nextCheck<deadline
     return finish(canRetry?'retry':'dead','smtp IP blocked',canRetry?nextCheck:0,e.responseCode)
    }
    const transient=type==='analytics'?e.retry!==false:e.responseCode>=400&&e.responseCode<500||['EDNS','ECONNECTION'].includes(e.code)
    const failures=(circuit.get(type)?.failures||0)+1
    circuit.set(type,{failures,until:failures>=3?Date.now()+minute:0})
    finish(transient&&j.attempt<3?'retry':'dead',transient?'transient':'delivery unconfirmed',Date.now()+Math.max((e.seconds||0)*1000,2000*2**j.attempt+Math.random()*1000),e.responseCode)
   }
  }finally{working=false}
 }
 return {get mail(){return available()},get mailState(){return mailState},verifyMail,analytics,send,capture,withdraw,work,health:()=>({last,working,lastCheck,lastBlock,nextCheck,breakers:[...circuit].map(([name,v])=>({name,...v}))})}
}
