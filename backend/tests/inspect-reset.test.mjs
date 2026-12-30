import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openDB} from '../scripts/sqlite.mjs'
import {inspectReset} from '../scripts/inspect-reset.mjs'

const start='2026-12-30T18:49:00+05:30',end='2026-12-30T13:22:00Z'
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'ddops-reset-'))
 t.after(()=>rmSync(dir,{force:true,recursive:true}))
 const file=join(dir,'copy.db'),db=openDB(file)
 const pin=db.prepare('SELECT id FROM bootstrap_store').bind().first().id
 db.prepare("INSERT INTO accounts(id,email,scope,role,state,verified,password) VALUES('a','test@example.invalid','local','viewer','active',1,'never-output')").bind().run()
 for(const [i,kind,state,at] of [[1,'verify','accepted',start],[2,'reset','dead',end],[3,'reset','accepted',start],[4,'reset','retry',start],[5,'reset','private-text',start]]){
  db.prepare("INSERT INTO jobs(id,actor,kind,state,created,ref) VALUES(?,'a',?,?,?,'private-link')").bind(String(i),kind,state,Date.parse(at)).run()
 }
 db.close()
 return {file,pin}
}

test('Pinned snapshot returns only aggregate reset states in a half-open time window',t=>{
 const {file,pin}=fixture(t),before=readFileSync(file)
 assert.deepEqual(inspectReset(file,pin,'Test@example.invalid',start,end),{
  snapshotAccount:'verified_with_password',resetJobs:{accepted:1,retry:1,unknown:1},evidence:'retained_jobs_for_current_account'})
 assert.deepEqual(inspectReset(file,pin,'missing@example.invalid',start,end),{
  snapshotAccount:'absent',resetJobs:{},evidence:'inconclusive'})
 assert.deepEqual(readFileSync(file),before)
})

test('Snapshot inspection rejects a different store, missing file and ambiguous time bounds',t=>{
 const {file,pin}=fixture(t)
 for(const [path,key,from,to] of [[file,'0'.repeat(32),start,end],[file+'-missing',pin,start,end],[file,pin,start.slice(0,19),end],
  [file,pin,end,start],[file,pin,start,'2027-01-01T12:34:00Z']]){
  assert.throws(()=>inspectReset(path,key,'test@example.invalid',from,to))
 }
 assert.equal(existsSync(file+'-missing'),false)
})
