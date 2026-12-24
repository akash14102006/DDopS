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


test('Hosted invitations grant jury access only during their validity window',async()=>{
 const {randomBytes,scryptSync}=await import('node:crypto')
 const token=randomBytes(32).toString('base64url')
 const salt=randomBytes(24).toString('hex')
 const invite=scryptSync(token,salt,64,{N:16384,r:8,p:8,maxmem:256*1024*1024}).toString('hex')
 const login=juryLogin({salt,invite,until:Date.now()+60000},true)
 const request=(login='jury')=>Object.assign(Readable.from([JSON.stringify({login,invitation:token})]),{headers:{'content-type':'application/json'}})
 assert.equal((await login(request('admin'))).status,401)
 assert.deepEqual((await login(request())).user,{actor:'jury',role:'jury',scope:'local'})
 const expired=juryLogin({salt,invite,until:Date.now()-1},true)
 assert.equal((await expired(request())).status,401)
})

test('The published pass creates separate guest sessions only in the hosted workspace',async()=>{
 const {readFileSync}=await import('node:fs')
 const {scryptSync}=await import('node:crypto')
 const pass=readFileSync(new URL('../../docs/jury-access.md',import.meta.url),'utf8').match(/\| `jury` \| `([^`]+)`/)[1]
 const body=JSON.stringify({login:'jury',password:pass})
 const request=()=>Object.assign(Readable.from([body]),{headers:{'content-type':'application/json','content-length':String(body.length)}})
 const auth=juryLogin({publicJury:true},true)
 const {user}=await auth(request())
 assert.equal(user.guest,true)
 assert.equal(user.role,'jury')
 assert.match(user.actor,/^guest-/)
 assert.notEqual((await auth(request())).user.actor,user.actor)
 assert.equal((await juryLogin()(request())).status,401)
 const locked=juryLogin({salt:'isolated',hash:scryptSync('private','isolated',64).toString('hex')},true)
 assert.equal((await locked(request())).status,401)
})
