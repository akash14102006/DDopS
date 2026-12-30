import {Writable} from 'node:stream'
import {wrapDB} from './sqlite.mjs'
import {queueErasure} from './erasure.mjs'
import {policies} from './policies.mjs'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,realpathSync,statSync} from 'node:fs'
import {userInfo,homedir} from 'node:os'
import {resolve,isAbsolute} from 'node:path'
import {createInterface} from 'node:readline/promises'
import {address,mfa} from './credentials.mjs'

const idPattern=/^u-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const hosted='https://ddops-50049432039.development.catalystappsail.in'

export function runtime(env){
 if(env.NODE_ENV==='production'&&env.DDOPS_CATALYST==='1'&&env.X_ZOHO_CATALYST_LISTEN_PORT&&
    env.ORIGIN===hosted&&isAbsolute(env.DB_FILE||''))return 'catalyst-in-development'
 if(!env.DDOPS_CATALYST&&!env.X_ZOHO_CATALYST_LISTEN_PORT&&env.NODE_ENV!=='production'&&
    (!env.ORIGIN||/^http:\/\/127\.0\.0\.1:\d+$/.test(env.ORIGIN)))return 'local'
 throw Error('Unrecognized target')
}

// Database host only. The approval file and database must be protected by host ACLs.
export function provision(db,approval,{operator,environment,key,code,apply=false,preview,checkGoogle}){
 if(checkGoogle!==undefined&&apply)throw Error('Identity comparison is read-only')
 const {store,source,tenant,target,expires}=approval
 if(!idPattern.test(target)||!(source==='local'||(/^org-/.test(source)&&idPattern.test(source.replace(/^org-/,'u-'))))||
    !/^[a-z0-9-]{1,64}$/.test(tenant))throw Error('Invalid designation')
 const sql=(q,...p)=>db.prepare(q).bind(...p)
 const one=(...p)=>sql(...p).first(),run=(...p)=>sql(...p).run()
 return db.transaction(()=>{
  const at=Date.now(),request=randomUUID()
  function finish(result){
   if(apply){
    run('INSERT INTO bootstrap_audit VALUES(?,?,?,?,?,?,?,?)',request,at,operator,environment,target,source,tenant,result)
    run("INSERT INTO security_events(at,actor,scope,action,result,request_id) VALUES(?,?,?,'bootstrap',?,?)",at,target,'local',result,request)
   }
   return result
  }
  if(!operator||operator!==approval.operator||!['local','catalyst-in-development'].includes(environment)||
     environment!==approval.environment||tenant!=='local'||!Number.isSafeInteger(expires)||
     expires<=at||expires>at+3600000||!one('SELECT 1 FROM bootstrap_store WHERE id=?',store))return finish('denied')
  if(one('SELECT 1 FROM admin_bootstrap WHERE scope=?',tenant)||
     one("SELECT 1 FROM accounts WHERE scope=? AND role='admin'",tenant))return finish('sealed')
  const a=one("SELECT * FROM accounts WHERE id=? AND scope=? AND role='viewer' AND state='active' AND verified IS NOT NULL",target,source)
  // Verify a specific approved Google identity before asking the owner to enroll.
  // No lookup by email, no fallback to another store, and no identifying output.
  if(checkGoogle!==undefined){
   const expected=address(checkGoogle)
   if(!a?.google||a.email!==expected)return 'not matched'
   return 'matched'
  }
  if(!a?.mfa||!a.password||!one("SELECT 1 FROM choices WHERE actor=? AND purpose='terms' AND value=1 AND hash=?",target,policies.hash)||
     (source!==tenant&&one('SELECT 1 FROM accounts WHERE scope=? AND id<>?',source,target)))return finish('ineligible')
  const otp=mfa(key)
  if(!otp)return finish('factor unavailable')
  if(!apply){
   if(preview){
    const parts=/^([a-z0-9])[^@\s]*@([a-z0-9])[a-z0-9.-]*$/i.exec(a.email||'')
    preview({email:parts?parts[1]+'***@'+parts[2]+'***':'[masked]',accountId:a.id,workspace:tenant})
   }
   return 'eligible'
  }
  let step
  if(!/^\d{6}$/.test(code))return finish('factor denied')
  try{step=otp.step(a.id,a.mfa,code)}catch{return finish('factor denied')}
  if(!step||step<=a.last_step)return finish('factor denied')
  queueErasure(run,target)
  const change=run("UPDATE accounts SET scope=?,role='admin',pending_mfa=NULL,analytics=0,subject=?,revision=revision+1,last_step=? WHERE id=? AND scope=? AND role='viewer'",tenant,randomUUID(),step,target,source)
  if(change.meta.changes!==1||!one('SELECT 1 FROM admin_bootstrap WHERE scope=? AND actor=?',tenant,target))throw Error('Grant rolled back')
  run('DELETE FROM account_sessions WHERE actor=?',target)
  run('DELETE FROM account_links WHERE actor=?',target)
  run("UPDATE jobs SET state='cancelled',ref=NULL WHERE actor=? AND kind IN ('reset','email','verify') AND state IN ('queued','retry')",target)
  return finish('ok')
 })
}

async function main(){
 if(!process.stdin.isTTY||!process.stdout.isTTY||process.argv.length>3||
    !['--apply','--dry-run','--check-google'].includes(process.argv[2]||'--dry-run'))throw Error()
 try{process.loadEnvFile('.env')}catch(e){if(e.code!=='ENOENT')throw e}
 const env=process.env,environment=runtime(env),operator=userInfo().username
 const file=resolve(homedir(),'.ddops','bootstrap-approval.json')
 const stat=statSync(file)
 if(process.platform!=='win32'&&((stat.mode&0o077)||stat.uid!==process.getuid()))throw Error()
 const approval=JSON.parse(readFileSync(file,'utf8'))
 const apply=process.argv[2]==='--apply'
 let db
 if(env.DDOPS_STORAGE==='postgres'){
  if(env.DB_FILE||environment!=='local'||approval.store!==env.DDOPS_WEB_STORE_ID)throw Error()
  const target=new URL(env.DDOPS_BOOTSTRAP_POSTGRES)
  if(approval.database!=='postgresql://'+target.host+target.pathname)throw Error()
  const {openPostgres}=await import('./postgres.mjs')
  db=openPostgres(env,null,true)
 }else{
  if(env.DDOPS_STORAGE||env.DDOPS_BOOTSTRAP_POSTGRES||env.DDOPS_WEB_POSTGRES)throw Error()
  const path=realpathSync(env.DB_FILE||'data/ddops.db')
  if(approval.database!==path||!statSync(path).isFile())throw Error()
  if(environment==='catalyst-in-development'&&(!env.DDOPS_WEB_STORE_ID||approval.store!==env.DDOPS_WEB_STORE_ID))throw Error()
  const raw=new DatabaseSync(path,{readOnly:!apply})
  raw.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON')
  db=wrapDB(raw,null,!apply)
 }
 try{
  const options={operator,environment,key:env.DDOPS_MFA_KEY}
  if(process.argv[2]==='--check-google'){
   process.stdout.write('Approved Google email to compare (hidden): ')
   const output=new Writable({write(chunk,encoding,done){done()}})
   const hidden=createInterface({input:process.stdin,output,terminal:true,historySize:0})
   try{
    const email=(await hidden.question('')).trim()
    return provision(db,approval,{operator,environment,checkGoogle:email})
   }finally{hidden.close();process.stdout.write('\n')}
  }
  const result=provision(db,approval,{...options,preview:record=>console.log(JSON.stringify(record))})
  if(!apply)return result
  if(result!=='eligible')return provision(db,approval,{...options,apply:true})
  const prompt=createInterface({input:process.stdin,output:process.stdout})
  try{
   if(await prompt.question('Confirm the approved account and database. Type GRANT: ')!=='GRANT')return 'cancelled'
  }finally{prompt.close()}
  process.stdout.write('Account holder, enter a fresh authenticator code (hidden): ')
  const output=new Writable({write(chunk,encoding,done){done()}})
  const hidden=createInterface({input:process.stdin,output,terminal:true,historySize:0})
  try{
   const code=(await hidden.question('')).trim()
   return provision(db,approval,{...options,code,apply:true})
  }finally{hidden.close();process.stdout.write('\n')}
 }finally{db.close()}
}
if(import.meta.main){
 try{
  const result=await main()
  console.log('Bootstrap',result)
  if(!['eligible','ok','matched'].includes(result))process.exitCode=1
 }catch{
  console.error('Bootstrap refused. Check protected approval, runtime, database and migration.')
  process.exitCode=1
 }
}
