import {test} from 'node:test'
import assert from 'node:assert/strict'
import {outbox} from '../scripts/outbox.mjs'

test('A transient SMTP outage at startup recovers without restarting or resending',async t=>{
 t.mock.timers.enable({apis:['Date'],now:1000})
 let attempts=0
 const transport={async verify(){
  if(++attempts<3)throw Object.assign(Error('private'),{code:'ETIMEDOUT'})
  return true
 }}
 const box=outbox({env:{},transport,one:()=>null,run:()=>{},tx:f=>f()})
 await box.verifyMail()
 assert.equal(box.mailState,'unavailable')
 t.mock.timers.tick(59999)
 await box.work()
 assert.equal(attempts,1)
 t.mock.timers.tick(1)
 await Promise.all([box.work(),box.work()])
 assert.equal(attempts,2)
 assert.equal(box.health().nextCheck,181000)
 t.mock.timers.tick(120000)
 await box.work()
 assert.equal(box.mail,true)
 assert.equal(box.health().nextCheck,null)
})

test('Blocked SMTP pauses email signups and keeps provider errors private',async()=>{
 let blocked=true
 const transport={async verify(){
  if(blocked)throw Object.assign(Error('private diagnostic'),{responseCode:525,code:'EAUTH'})
  return true
 }}
 const box=outbox({env:{SMTP_HOST:'smtp-relay.brevo.com'},transport})
 assert.equal(box.mail,false)
 await box.verifyMail()
 assert.equal(box.mailState,'ip_blocked')
 assert.equal(box.mail,false)
 assert.ok(!JSON.stringify(box.health()).includes('private'))
 blocked=false
 await box.verifyMail()
 assert.equal(box.mailState,'ready')
 assert.equal(box.mail,true)
})

test('A blocked sender checks authentication once per cooldown without sending mail',async t=>{
 t.mock.timers.enable({apis:['Date'],now:1000})
 let checks=0
 const transport={async verify(){
  if(++checks<=2)throw Object.assign(Error('private diagnostic'),{responseCode:525})
  return true
 }}
 const box=outbox({env:{SMTP_HOST:'smtp-relay.brevo.com'},transport,one:()=>null,run:()=>{},tx:f=>f()})
 await Promise.all([box.verifyMail(),box.verifyMail()])
 assert.deepEqual(box.health().lastBlock,{at:1000,code:525,state:'ip_blocked'})
 t.mock.timers.tick(30*60000-1)
 await box.work()
 assert.equal(checks,1)
 t.mock.timers.tick(1)
 await Promise.all([box.work(),box.work()])
 assert.equal(checks,2)
 t.mock.timers.tick(60*60000)
 await box.work()
 assert.equal(box.mail,true)
 assert.equal(checks,3)
 assert.equal(box.health().nextCheck,null)
 assert.equal(box.health().lastBlock.code,525)
})

test('Credential rejection does not schedule repeated authentication attempts',async()=>{
 const transport={async verify(){throw Object.assign(Error(),{code:'EAUTH',responseCode:535})}}
 const box=outbox({env:{SMTP_HOST:'smtp-relay.brevo.com'},transport})
 await box.verifyMail()
 assert.equal(box.mailState,'authentication_failed')
 assert.equal(box.health().nextCheck,null)
})

test('Catalyst SMTP connection events contain only state and numeric status',async t=>{
 const logs=[]
 t.mock.method(console,'info',line=>logs.push(JSON.parse(line)))
 const box=outbox({env:{DDOPS_CATALYST:'1',SMTP_HOST:'smtp-relay.brevo.com'},transport:{
  async verify(){throw Object.assign(Error('private diagnostic'),{responseCode:525})}
 }})
 await box.verifyMail()
 assert.deepEqual(logs,[{event:'smtp.connection',state:'ip_blocked',code:525}])
})
