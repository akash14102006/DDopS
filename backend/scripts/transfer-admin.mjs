import {randomUUID} from 'node:crypto'
import {createInterface} from 'node:readline/promises'
import {openDB} from './sqlite.mjs'
import {mfa} from './credentials.mjs'
import {policies} from './policies.mjs'

// Both members must be present. Never send either authenticator code to another person.
export function transfer(db,from,to,key){
 const otp=mfa(key)
 if(!otp)throw Error('MFA key unavailable')
 db.transaction(()=>{
  const sql=(q,...args)=>db.prepare(q).bind(...args)
  const change=randomUUID()
  function member(input,role){
   const a=sql("SELECT id,role,mfa,last_step FROM accounts WHERE scope='local' AND state='active' AND email=? AND verified IS NOT NULL AND password IS NOT NULL AND mfa IS NOT NULL",input.email.trim().toLowerCase()).first()
   if(!a||!role.includes(a.role)||!sql("SELECT 1 FROM choices WHERE actor=? AND purpose='terms' AND hash=? AND value=1",a.id,policies.hash).first())throw Error('Ineligible member')
   const step=otp.step(a.id,a.mfa,input.code)
   if(!step||step<=a.last_step)throw Error('Use fresh authenticator codes')
   return {id:a.id,step}
  }
  const previous=member(from,['admin'])
  const successor=member(to,['operator','reviewer'])
  for(const [person,role] of [[previous,'viewer'],[successor,'admin']]){
   sql('UPDATE accounts SET role=?,revision=revision+1,last_step=? WHERE id=?',role,person.step,person.id).run()
   sql('DELETE FROM account_sessions WHERE actor=?',person.id).run()
   sql('DELETE FROM account_links WHERE actor=?',person.id).run()
   sql('DELETE FROM team_invites WHERE issuer=?',person.id).run()
   sql("UPDATE jobs SET state='cancelled',ref=NULL WHERE actor=? AND kind IN ('reset','email','invite') AND state IN ('queued','retry')",person.id).run()
   sql("UPDATE ai_runs SET state='cancelled' WHERE actor=? AND state='submitting'",person.id).run()
   sql("INSERT INTO security_events(at,actor,scope,action,result,request_id) VALUES(?,?,'local',?,'ok',?)",Date.now(),person.id,'transfer_to_'+role,change).run()
  }
 })
}

if(import.meta.main){
 if(!process.stdin.isTTY||process.env.NODE_ENV==='production')throw Error('Interactive local setup required')
 try{process.loadEnvFile('.env')}catch(e){if(e.code!=='ENOENT')throw e}
 const prompt=createInterface({input:process.stdin,output:process.stdout})
 const db=openDB('data/ddops.db')
 try{
  const from={email:await prompt.question('Current admin email: ')}
  const to={email:await prompt.question('Successor email (operator or reviewer): ')}
  if(await prompt.question('Both sessions will end. Type TRANSFER to proceed: ')!=='TRANSFER')throw Error('Cancelled')
  from.code=await prompt.question('Current admin authenticator code: ')
  to.code=await prompt.question('Successor authenticator code: ')
  transfer(db,from,to,process.env.DDOPS_MFA_KEY)
  console.log('Transfer recorded. Sign in with the next codes.')
 }finally{prompt.close();db.close()}
}
