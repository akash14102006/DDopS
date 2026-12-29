import {test} from 'node:test'
import assert from 'node:assert/strict'
import {outbox} from '../scripts/outbox.mjs'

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
