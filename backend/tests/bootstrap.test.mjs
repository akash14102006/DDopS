import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Worker} from 'node:worker_threads'
import {TOTP} from 'otpauth'
import {mfa} from '../scripts/credentials.mjs'
import {openDB} from '../scripts/sqlite.mjs'
import {policies} from '../scripts/policies.mjs'
import {provision,runtime} from '../scripts/bootstrap-admin.mjs'

function setup(t){
 const temp=mkdtempSync(join(tmpdir(),'ddops-provision-')),path=join(temp,'test.db')
 const db=openDB(path),key=randomBytes(32).toString('base64')
 t.after(()=>{db.close();rmSync(temp,{recursive:true,force:true})})
 const sql=(q,...p)=>db.prepare(q).bind(...p)
 const store=sql("SELECT id FROM bootstrap_store").first().id
 function viewer(){
  const target='u-'+randomUUID(),source='org-'+randomUUID()
  const {box,seed}=mfa(key).create(target)
  sql("INSERT INTO accounts(id,scope,state,verified,role,mfa,password) VALUES(?,?,'active',1,'viewer',?,?)",target,source,box,randomUUID()).run()
  sql("INSERT INTO choices VALUES(?,'terms',1,?,?)",target,policies.hash,Date.now()).run()
  sql("INSERT INTO account_sessions VALUES(?,?,1,?,1)",randomUUID(),target,Date.now()+60000).run()
  const approval={target,source,tenant:'local',operator:'owner',environment:'local',store,expires:Date.now()+60000}
  const options={operator:'owner',environment:'local',key,code:new TOTP({secret:seed}).generate(),apply:true}
  return {approval,options}
 }
 return {db,path,sql,viewer}
}

test('A dry run makes no changes. Approval pins tenant, identity, database, operator and runtime',t=>{
 const {db,sql,viewer}=setup(t),{approval:a,options:o}=viewer(),other=viewer()
 assert.equal(provision(db,a,{...o,apply:false}),'eligible')
 assert.equal(sql('SELECT count(*) n FROM bootstrap_audit').first().n,0)
 for(const change of [{tenant:'other'},{operator:'other'},{store:randomUUID()},{expires:0},{environment:'catalyst-in-development'}])
  assert.equal(provision(db,{...a,...change},o),'denied')
 assert.equal(provision(db,{...a,source:other.approval.source},o),'ineligible')
 assert.equal(provision(db,a,{...o,code:''}),'factor denied')
 sql('UPDATE accounts SET verified=NULL WHERE id=?',a.target).run()
 assert.equal(provision(db,a,o),'ineligible')
 assert.equal(sql("SELECT count(*) n FROM accounts WHERE role='viewer'").first().n,2)
 assert.equal(sql('SELECT count(*) n FROM account_sessions').first().n,2)
 assert.equal(sql("SELECT count(*) n FROM bootstrap_audit WHERE result<>'ok'").first().n,8)
 assert.throws(()=>runtime({NODE_ENV:'production'}))
 assert.throws(()=>runtime({DDOPS_CATALYST:'1'}))
 assert.equal(runtime({}),'local')
})

test('An existing admin seals the tenant even after demotion',t=>{
 const {db,sql,viewer}=setup(t),{approval,options}=viewer()
 sql("INSERT INTO accounts(id,state,scope,role) VALUES('previous','active','local','admin')").run()
 assert.equal(provision(db,approval,options),'sealed')
 sql("UPDATE accounts SET role='viewer'").run()
 assert.equal(provision(db,approval,options),'sealed')
 assert.throws(()=>sql('DELETE FROM admin_bootstrap').run())
 assert.throws(()=>sql('UPDATE bootstrap_audit SET result=?','ok').run())
})

test('Two independent database connections grant once, reject conflicts and revoke only the winning session',async t=>{
 const {db,sql,path,viewer}=setup(t),first=viewer(),second=viewer()
 const worker=new URL('data:text/javascript,'+encodeURIComponent(`
  import {parentPort,workerData} from 'node:worker_threads'
  import {openDB} from '${new URL('../scripts/sqlite.mjs',import.meta.url)}'
  import {provision} from '${new URL('../scripts/bootstrap-admin.mjs',import.meta.url)}'
  const {path,approval,options}=workerData,db=openDB(path)
  try{parentPort.postMessage(provision(db,approval,options))}finally{db.close()}
 `))
 function attempt(input){
  return new Promise((ok,fail)=>{
   const w=new Worker(worker,{workerData:{path,...input}})
   w.on('error',fail)
   let result
   w.on('message',r=>result=r)
   w.on('exit',code=>code?fail(Error('worker failed')):ok(result))
  })
 }
 const outcomes=await Promise.all([attempt(first),attempt(second)])
 assert.deepEqual([...outcomes].sort(),['ok','sealed'])
 const winner=outcomes[0]==='ok'?first:second
 assert.equal(provision(db,winner.approval,winner.options),'sealed')
 assert.equal(sql("SELECT count(*) n FROM accounts WHERE role='admin'").first().n,1)
 assert.equal(sql("SELECT count(*) n FROM bootstrap_audit WHERE result='ok'").first().n,1)
 assert.notEqual(sql("SELECT actor FROM account_sessions").first().actor,winner.approval.target)
 assert.equal(sql("SELECT count(*) n FROM account_sessions").first().n,1)
})

test('Only an eligible dry run reveals the masked designation',t=>{
 const {db,sql,viewer}=setup(t),{approval,options}=viewer()
 const records=[]
 const dry={...options,apply:false,preview:record=>records.push(record)}
 sql("UPDATE accounts SET email='owner@example.invalid' WHERE id=?",approval.target).run()
 assert.equal(provision(db,approval,{...dry,operator:'unknown'}),'denied')
 assert.equal(records.length,0)
 assert.equal(provision(db,approval,dry),'eligible')
 assert.deepEqual(records,[{email:'o***@e***',accountId:approval.target,workspace:'local'}])
 sql("UPDATE accounts SET verified=NULL WHERE id=?",approval.target).run()
 assert.equal(provision(db,approval,dry),'ineligible')
 assert.equal(records.length,1)
 assert.equal(sql("SELECT role FROM accounts WHERE id=?",approval.target).first().role,'viewer')
})

test('Private Google comparison works before MFA and cannot issue an administrator grant',t=>{
 const {db,sql,viewer}=setup(t),{approval,options}=viewer()
 sql("UPDATE accounts SET email='verified@example.invalid',google='sub',mfa=NULL,password=NULL WHERE id=?",approval.target).run()
 const check={...options,apply:false,checkGoogle:'Verified@example.invalid',preview:()=>assert.fail('Unexpected identity output')}
 assert.equal(provision(db,approval,check),'matched')
 assert.equal(provision(db,approval,{...check,checkGoogle:'another@example.invalid'}),'not matched')
 assert.equal(provision(db,{...approval,store:randomUUID()},check),'denied')
 assert.equal(provision(db,{...approval,expires:0},check),'denied')
 assert.equal(provision(db,{...approval,target:'u-'+randomUUID()},check),'not matched')
 assert.throws(()=>provision(db,approval,{...check,apply:true}))
 assert.equal(provision(db,approval,{...options,apply:false}),'ineligible')
 sql('UPDATE accounts SET google=NULL WHERE id=?',approval.target).run()
 assert.equal(provision(db,approval,check),'not matched')
 assert.equal(sql('SELECT count(*) n FROM bootstrap_audit').first().n,0)
 assert.equal(sql('SELECT count(*) n FROM account_sessions').first().n,1)
 assert.equal(sql('SELECT role FROM accounts WHERE id=?',approval.target).first().role,'viewer')
})
