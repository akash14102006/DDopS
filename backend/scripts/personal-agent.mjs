import {check} from './credentials.mjs'
import {digest} from './outbox.mjs'
import {randomUUID} from 'node:crypto'

const model='openai/gpt-oss-20b'
const windows=[['Minute',60000,3,6000],['5 hours',18000000,15,24000],['24 hours',86400000,40,60000]]
export function personalAgent({one,all,run,tx,env}){
 const waiting=new Set()
 let active=0
 const ready=()=>Boolean(env.GROQ_API_KEY)
 function usage(a){
  const prefix='personal:'+digest(a.id)+':'
  const now=Date.now()
  const rows=all('SELECT k,t FROM admission_events WHERE k LIKE ? AND t>?',prefix+'%',now-86400000)
  return {model,ready:ready(),windows:windows.map(([label,ms,requests,tokens])=>{
   const recent=rows.filter(x=>Number(x.t)>now-ms)
   return {label,requests,tokens,count:recent.length,used:recent.reduce((s,x)=>s+Number(x.k.split(':').at(-1)),0)}
  })}
 }
 async function ask(a,question,valid){
  check(ready(),'Groq is unavailable on this server.',409)
  check(typeof question==='string'&&question.trim()&&Buffer.byteLength(question)<=1200,'Enter a shorter question.',422)
  check(!/gsk_|bearer\s|password\s*[:=]|@|https?:\/\//i.test(question),'Remove credentials, email addresses and links.',422)
  check(!waiting.has(a.id)&&waiting.size<8,'Agent busy. Retry shortly.',429)
  waiting.add(a.id)
  let running=false
  try{
   const end=Date.now()+10000
   while(active>=2){
    check(Date.now()<end,'Queue full. Retry shortly.',429)
    await new Promise(r=>setTimeout(r,150))
   }
   active++;running=true
   const events=all('SELECT at,action,result FROM security_events WHERE actor=? AND scope=? ORDER BY at DESC LIMIT 5',a.id,a.scope)
   const messages=[{role:'system',content:'Explain only the supplied personal account activity. Cite event times. Never claim access to shared logs. Give a concise answer and one safe next step.'},{role:'user',content:JSON.stringify({question,events})}]
   const reserve=Buffer.byteLength(JSON.stringify(messages))+1024
   const prefix='personal:'+digest(a.id)+':'+randomUUID()+':'
   tx(()=>{
    check(valid(),'Sign in again.',401)
    for(const w of usage(a).windows)check(w.count<w.requests&&w.used+reserve<=w.tokens,w.label+' usage limit reached.',429)
    run('INSERT INTO admission_events(k,t) VALUES(?,?)',prefix+reserve,Date.now())
   })
   let response,data
   try{
    response=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
     headers:{Authorization:'Bearer '+env.GROQ_API_KEY,'Content-Type':'application/json'},
     body:JSON.stringify({model,messages,max_completion_tokens:768,reasoning_effort:'low',reasoning_format:'hidden'})})
    data=await response.json()
   }catch{check(false,'Groq delivery unconfirmed. Reservation retained.',502)}
   if(!response.ok){
    if([400,401,403,429].includes(response.status))run('UPDATE admission_events SET k=? WHERE k=?',prefix+0,prefix+reserve)
    check(false,'Groq returned HTTP '+response.status+'.',response.status===429?429:502)
   }
   const tokens=data.usage?.total_tokens
   if(Number.isSafeInteger(tokens)&&tokens>=0)run('UPDATE admission_events SET k=? WHERE k=?',prefix+tokens,prefix+reserve)
   check(valid(),'Sign in again.',401)
   const answer=data.choices?.[0]?.message?.content
   check(typeof answer==='string'&&answer.trim(),'No answer received.',502)
   const id=randomUUID()
   tx(()=>{
    check(valid(),'Sign in again.',401)
    run('INSERT INTO personal_reports(id,actor,scope,created,model,tokens,answer,evidence) VALUES(?,?,?,?,?,?,?,?)',id,a.id,a.scope,Date.now(),model,tokens??null,answer,JSON.stringify(events))
   })
   return {answer,tokens,model,id}
  }finally{waiting.delete(a.id);if(running)active--}
 }
 return {usage,ask}
}
