import {test} from 'node:test'
import assert from 'node:assert/strict'
import {openDB} from '../scripts/sqlite.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {accounts} from '../scripts/accounts.mjs'
import {policies} from '../scripts/policies.mjs'
import {Readable} from 'node:stream'

test('Expired leases, restart, tenant separation and verified backup',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'ddops-grant-'))
 const path=join(dir,'state.db'),backup=join(dir,'backup.db')
 let db=openDB(path)
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})})
 const sql=(q,...p)=>db.prepare(q).bind(...p)
 const now=Date.now()
 for(const scope of ['one','two']){
  sql("INSERT INTO accounts(id,scope,role,state,verified,mfa,subject) VALUES(?,?,'admin','active',?,'configured',?)",scope,scope,now,scope).run()
  sql("INSERT INTO choices VALUES(?,'terms',1,?,?)",scope,policies.hash,now).run()
  sql('INSERT INTO account_sessions VALUES(?,?,?,?,1)',scope,scope,now,now+60000).run()
 }
 sql("INSERT INTO jobs VALUES('a','one','one','changed',NULL,?,'running',?,1,'abandoned',?,'',NULL)",now,now,now-1).run()
 db.backup(backup);db.close()
 db=openDB(backup)
 assert.equal(sql('PRAGMA integrity_check').first().integrity_check,'ok')
 const svc=accounts(db,'http://localhost','sid',{})
 await svc.box.work()
 assert.equal(sql("SELECT state FROM jobs WHERE id='a'").first().state,'dead')
 const get=async key=>{
  const req=Object.assign(Readable.from([]),{method:'GET',headers:{}})
  return svc.handle(req,{writeHead(status){assert.equal(status,200);return this},end:JSON.parse},new URL('http://localhost/api/account/operations'),key)
 }
 const a=await get('one'),b=await get('two')
 assert.deepEqual(a.team.map(x=>x.id),['one'])
 assert.equal(a.jobs.length,1)
 assert.equal(b.jobs.length,0)
 assert.equal(svc.session('one').user.actor,'one')
 svc.logout('one')
 assert.equal(svc.session('one'),undefined)
 assert.equal(svc.session('two').user.scope,'two')
})
