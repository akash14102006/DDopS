import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {juryLogin,localJury} from '../scripts/jury.mjs'

test('Jury sign-in requires an isolated local launch',()=>{
 const enabled={DDOPS_JURY:'1'}
 const run=env=>localJury(env,false,'127.0.0.1','http://127.0.0.1:8787',8787)
 assert.equal(run({}),false)
 assert.equal(run(enabled),true)
 for(const prop of ['USERS_FILE','DB_FILE','DDOPS_STORE','DDOPS_HOME','NODE_ENV','FEDEX_ENABLED']){
  assert.throws(()=>run({...enabled,[prop]:prop==='NODE_ENV'?'production':'true'}))
 }
 assert.throws(()=>localJury(enabled,false,'0.0.0.0','http://127.0.0.1:8787',8787))
 assert.throws(()=>localJury(enabled,true,'127.0.0.1','http://127.0.0.1:8787',8787))
})
test('Jury authentication rejects invalid credentials and throttles failures',async()=>{
 const login=juryLogin()
 function request(login){
  const body=JSON.stringify({login,password:'invalid'})
  return Object.assign(Readable.from([body]),{headers:{'content-length':String(body.length),'content-type':'application/json'}})
 }
 for(const id of ['jury','admin','jury','jury','jury'])assert.equal((await login(request(id))).status,401)
 const limited=await login(request('jury'))
 assert.equal(limited.status,429)
 assert.ok(limited.retry>0)
})

