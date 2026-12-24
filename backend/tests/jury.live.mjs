// Run explicitly with DDOPS_JURY_PASSWORD in the environment on a local jury instance.
import assert from 'node:assert/strict'
const password=process.env.DDOPS_JURY_PASSWORD
if(!password)throw Error('Provide the private jury password via DDOPS_JURY_PASSWORD')
const origin='http://127.0.0.1:'+Number(process.env.PORT||8787)
const send=(path,data,cookie='')=>fetch(origin+path,{method:'POST',redirect:'error',headers:{
 Origin:origin,Cookie:cookie,'Content-Type':'application/json','X-DDOps':'console'
},body:JSON.stringify(data)})
const read=(path,cookie='')=>fetch(origin+path,{headers:{Cookie:cookie},redirect:'error'})
assert.equal((await read('/api/me')).status,401)
assert.equal((await send('/api/session',{login:'jury',password:'invalid'})).status,401)
const session=await send('/api/session',{login:'jury',password})
assert.equal(session.status,204)
assert.match(session.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/)
const cookie=session.headers.get('set-cookie').split(';')[0]
try{
 const me=await (await read('/api/me',cookie)).json()
 assert.equal(me.role,'jury')
 assert.deepEqual(me.actions,['read'])
 for(const path of ['/api/ops/overview','/api/ops/investigations','/api/ops/sources','/api/ops/usage']){
  assert.equal((await read(path,cookie)).status,200,path)
 }
 for(const path of ['/api/key','/api/ops/fedex','/api/observer/decision','/api/ops/settings']){
  assert.equal((await send(path,{},cookie)).status,403,path)
 }
}finally{
 assert.equal((await send('/api/logout',{},cookie)).status,204)
}
assert.equal((await read('/api/me',cookie)).status,401)
console.log('Jury session, read access, administrative denials and logout verified.')

