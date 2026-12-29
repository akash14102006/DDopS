import {queueErasure} from './erasure.mjs'
import nodemailer from 'nodemailer'
import {randomBytes,randomUUID,createHash} from 'node:crypto'
export const digest=s=>createHash('sha256').update(s).digest('hex')
export const secret=()=>randomBytes(32).toString('base64url')
const mailTitles={verify:'Verify your email',reset:'Reset your password',email:'Confirm your new email',changed:'Your account security changed',deletion:'Your account deletion request',invite:'Join a DDopS workspace'}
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
 async function verifyMail(){
  if(!mail)return
  try{mailState=await mail.verify()?'ready':'unavailable'}
  catch(e){mailState=mailFailure(e)}
 }
 const analytics=env.DDOPS_ANALYTICS_APPROVED==='1'&&['https://us.i.posthog.com','https://eu.i.posthog.com'].includes(env.POSTHOG_HOST)&&!!env.POSTHOG_PROJECT_TOKEN
 function add(a,kind,ref,id=randomUUID()){
  const now=Date.now()
  run("INSERT OR IGNORE INTO jobs(id,actor,scope,kind,ref,created,state,due) VALUES(?,?,?,?,?,?,'queued',?)",id,a.id,a.scope,kind,ref,now,now)
  return id
 }
 function send(a,kind,to=a.email){
  if(!mail)return
  if(['verify','reset','email'].includes(kind)){
   run('DELETE FROM account_links WHERE actor=? AND purpose=?',a.id,kind)
   run("UPDATE jobs SET state='cancelled',ref=NULL WHERE actor=? AND kind=? AND state IN ('queued','retry')",a.id,kind)
  }
  add(a,kind,to)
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
  const j=all("SELECT * FROM jobs WHERE state IN ('queued','retry') AND due<=? ORDER BY kind='analytics',due LIMIT 100",now)
   .find(job=>(job.kind==='analytics'||available())&&(circuit.get(job.kind==='analytics'?'analytics':'mail')?.until||0)<=now)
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
   const j=tx(claim)
   if(!j)return
   const type=j.kind==='analytics'?'analytics':'mail'
   const finish=(state,reason=null,due=0)=>run("UPDATE jobs SET state=?,reason=?,due=?,finished=?,lease=NULL,ref=CASE WHEN ?='retry' THEN ref ELSE NULL END WHERE id=? AND lease=?",state,reason,due,Date.now(),state,j.id,j.lease)
   const a=one('SELECT * FROM accounts WHERE id=? AND scope=?',j.actor,j.scope)
   if(!a||Date.now()-j.created>3600000||(['closing','closed'].includes(a.state)&&j.kind!=='deletion'))return finish('cancelled')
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
     if(j.kind==='invite'&&!one("SELECT 1 FROM team_invites WHERE email=? AND issuer=? AND scope=? AND expires>?",j.ref,j.actor,j.scope,Date.now()))return finish('cancelled')
     if(j.kind==='reset'&&(!a.password||a.email!==j.ref)||j.kind==='verify'&&a.state!=='pending')return finish('cancelled')
     if(!mail||!mailTitles[j.kind])return finish('dead','mail unavailable')
     let text='If you did not request this, contact your workspace administrator.'
     if(['verify','reset','email'].includes(j.kind)){
      const token=secret()
      run('INSERT OR REPLACE INTO account_links VALUES(?,?,?,?,?)',digest(token),a.id,j.kind,j.ref,Date.now()+15*minute)
      text=origin+'/#'+j.kind+'='+token+'\n\nExpires in 15 minutes. '+text
     }
     if(j.kind==='invite')text='Register or sign in to review your invitation at '+origin+'/'
     const subject='DDopS AI · '+mailTitles[j.kind]
     const result=await mail.sendMail({from:env.SMTP_FROM,to:j.ref,subject,text,messageId:'<'+j.id+'@ddops.local>',
      html:'<h2>'+subject+'</h2><p>'+text.replace(/(https?:\/\/\S+)/,'<a href="$1">Open DDopS</a>').replaceAll('\n','<br>')+'</p>'})
     if(!result.accepted?.length)throw Error()
    }
    finish('accepted')
    circuit.delete(type)
   }catch(e){
    if(type==='mail'&&e.code==='EAUTH')mailState=mailFailure(e)
    const transient=type==='analytics'?e.retry!==false:e.responseCode>=400&&e.responseCode<500||['EDNS','ECONNECTION'].includes(e.code)
    const failures=(circuit.get(type)?.failures||0)+1
    circuit.set(type,{failures,until:failures>=3?Date.now()+minute:0})
    finish(transient&&j.attempt<3?'retry':'dead',transient?'transient':'delivery unconfirmed',Date.now()+Math.max((e.seconds||0)*1000,2000*2**j.attempt+Math.random()*1000))
   }
  }finally{working=false}
 }
 return {get mail(){return available()},get mailState(){return mailState},verifyMail,analytics,send,capture,withdraw,work,health:()=>({last,working,breakers:[...circuit].map(([name,v])=>({name,...v}))})}
}
