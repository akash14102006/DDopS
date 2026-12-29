import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {TOTP} from 'otpauth'
import {mfa} from '../scripts/credentials.mjs'
import {openDB} from '../scripts/sqlite.mjs'
import {policies} from '../scripts/policies.mjs'
import {transfer} from '../scripts/transfer-admin.mjs'

test('Admin handoff requires two fresh factors in one team and revokes both sessions',t=>{
 const db=openDB(),key=randomBytes(32).toString('base64')
 t.after(()=>db.close())
 const sql=(q,...args)=>db.prepare(q).bind(...args)
 function member(role,scope='local'){
  const id=randomUUID(),email=id+'@example.invalid'
  const {seed,box}=mfa(key).create(id)
  sql("INSERT INTO accounts(id,email,role,state,verified,scope,password,mfa) VALUES(?,?,?,'active',1,?,?,?)",id,email,role,scope,randomUUID(),box).run()
  sql("INSERT INTO choices VALUES(?,'terms',1,?,?)",id,policies.hash,Date.now()).run()
  sql("INSERT INTO account_sessions VALUES(?,?,1,?,1)",randomUUID(),id,Date.now()+60000).run()
  return {email,code:new TOTP({secret:seed}).generate()}
 }
 const from=member('admin'),to=member('reviewer'),outside=member('operator','other')
 const role=x=>sql('SELECT role FROM accounts WHERE email=?',x.email).first().role
 assert.throws(()=>transfer(db,from,outside,key),/Ineligible/)
 assert.throws(()=>transfer(db,from,{...to,code:'invalid'},key),/fresh/)
 assert.equal(role(from),'admin')
 transfer(db,from,to,key)
 assert.equal(role(to),'admin')
 assert.equal(role(from),'viewer')
 assert.equal(sql('SELECT count(*) n FROM account_sessions').first().n,1)
 assert.equal(sql('SELECT count(*) n FROM security_events').first().n,2)
 assert.throws(()=>transfer(db,from,to,key),/Ineligible/)
})
