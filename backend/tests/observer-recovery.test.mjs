import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {createRequire} from 'node:module'
import {setTimeout as wait} from 'node:timers/promises'
import {openDB} from '../scripts/sqlite.mjs'

test('Real MCP schema errors yield partial evidence, full outage and automatic rediscovery',async t=>{
 process.env.DDOPS_STORE='.verify-'+randomBytes(8).toString('hex')
 const {Client}=createRequire(new URL('../observer/connector.cjs',import.meta.url))('@modelcontextprotocol/sdk/client/index.js')
 const {observer}=await import('../scripts/observer.mjs')
 const original=Client.prototype.callTool
 let fail='volume',discoveries=0,gaps=0,reads=0
 // Isolated empty store. Ask the real server for an invalid limit to exercise its schema rejection.
 t.mock.method(Client.prototype,'callTool',function(data,...rest){
  const reject=fail==='all'||(fail==='volume'&&data.arguments.metric==='website.volume')
  return original.call(this,reject?{...data,arguments:{...data.arguments,limit:31}}:data,...rest)
 })
 const db=openDB()
 const o=observer('1234abcd',db,async()=>[],{discovered(){discoveries++},gap(){gaps++},tool(){reads++}})
 t.after(async()=>{await o.close();db.close()})
 const request=new Request('http://localhost/api/observer/summary')
 const summary=()=>o.route({path:'/api/observer/summary',url:new URL(request.url),request,scope:'local',role:'admin',actor:'isolated',method:'GET',env:{PRIVATE_READER:true}})
 const partial=await (await summary()).json()
 assert.equal(partial.state,'Partial')
 assert.deepEqual(partial.coverage,['website.volume'])
 assert.equal(gaps,1)
 assert.equal(reads,4)
 fail='all'
 assert.equal((await summary()).status,503)
 fail=null
 for(let i=0;i<100&&discoveries<2;i++)await wait(100)
 assert.equal(discoveries,2)
 assert.equal((await (await summary()).json()).state,'No data')
})
