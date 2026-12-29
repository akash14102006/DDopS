import {queueErasure} from './erasure.mjs'
import {openDB} from './sqlite.mjs'
import {policies} from './policies.mjs'
import {randomUUID} from 'node:crypto'
import {createInterface} from 'node:readline/promises'
import {mfa} from './credentials.mjs'
if(!process.stdin.isTTY||process.env.NODE_ENV==='production')throw Error('Local interactive setup only.')
try{process.loadEnvFile('.env')}catch(e){if(e.code!=='ENOENT')throw e}
const db=openDB('data/ddops.db')
const prompt=createInterface({input:process.stdin,output:process.stdout})
try{
 const email=(await prompt.question('Verified account email: ')).trim().toLowerCase()
 const code=(await prompt.question('Current authenticator code: ')).trim()
 const approval=await prompt.question('Grant this account control of the local workspace? Type GRANT: ')
 if(approval!=='GRANT')throw Error('Cancelled')
 db.transaction(()=>{
  const sql=(q,...p)=>db.prepare(q).bind(...p)
  if(sql("SELECT id FROM accounts WHERE scope='local' AND role='admin'").first())throw Error('Local administrator already exists.')
  const a=sql("SELECT * FROM accounts WHERE email=? AND verified IS NOT NULL AND state='active' AND role='viewer' AND mfa IS NOT NULL",email).first()
  const step=a&&mfa(process.env.DDOPS_MFA_KEY)?.step(a.id,a.mfa,code)
  if(!step||step<=a.last_step||!sql("SELECT 1 FROM choices WHERE actor=? AND purpose='terms' AND hash=?",a.id,policies.hash).first())throw Error('Verify email, accept terms and enroll MFA first. Use a fresh code.')
  queueErasure((...p)=>sql(...p).run(),a.id)
  sql("UPDATE accounts SET scope='local',role='admin',analytics=0,subject=?,revision=revision+1,last_step=? WHERE id=?",randomUUID(),step,a.id).run()
  sql('DELETE FROM account_sessions WHERE actor=?',a.id).run()
  sql("INSERT INTO security_events(at,actor,scope,action,result,request_id) VALUES(?,?,'local','bootstrap','ok',?)",Date.now(),a.id,randomUUID()).run()
 })
 console.log('First administrator enrolled. Sign in with the next code.')
}finally{prompt.close();db.close()}
