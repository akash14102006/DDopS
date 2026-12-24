import test from 'node:test'
import assert from 'node:assert/strict'
import {openDB} from '../scripts/sqlite.mjs'
import {serve,contract,conforms,fedexRules,classify,fedexConfig,retryAfter,fedTime} from '../dist/server/index.js'
import {randomUUID} from 'node:crypto'

function workspace(t){
 const DB=openDB()
 t.after(()=>DB.close())
 return (path,body,role='admin',scope='local')=>serve(new Request('http://127.0.0.1/api/'+path,{
  method:body?'POST':'GET',headers:{'X-DDOps':'console','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined
 }),{DB,STANDALONE:true},role?{scope,role,actor:'local-admin'}:null)
}
test('Only the production tracking operation is compiled',()=>{
 assert.equal(contract.endpoint,'https://apis.fedex.com/track/v1/trackingnumbers')
 assert.equal(contract.audit.paths.length,6)
 assert.equal(contract.audit.schemas,106)
 assert.deepEqual(Object.keys(contract.responses),['200','400','401','403','404','500','503'])
 assert.deepEqual(contract.codes,Object.keys(fedexRules).sort())
 assert(!JSON.stringify(contract).includes('example'))
})
test('Schema rejects missing body, missing required fields, invalid types and invalid enums',()=>{
 assert(!conforms(contract.request,undefined))
 assert(!conforms(contract.request,{}))
 for(const s of Object.values(contract.responses))assert(!conforms(s,null))
 assert(!conforms(contract.definitions.TrackingInfo,{}))
 assert(!conforms(contract.definitions.TrackingNumberInfo,{}))
 assert(!conforms(contract.definitions.Alert.properties.alertType,''))
 assert(!conforms(contract.definitions.ScanEvent.properties.date,Date.now()))
})
test('All carrier error codes have a deterministic route',()=>{
 for(const code of contract.codes)assert.notEqual(classify(code),'unknown')
 assert.equal(classify(null,429),'throttle')
 assert.equal(classify(null,401),'authentication')
 assert.equal(classify(null,503),'unavailable')
 assert.equal(classify(null),'unknown')
})
test('Rate control uses real timestamps and offset-free observations remain untimed',()=>{
 const now=Date.now()
 assert.equal(retryAfter('60',now),now+60000)
 assert.equal(fedTime(new Date(now).toISOString()),now)
 assert.equal(fedTime(new Date(now).toISOString().slice(0,-1)),null)
})
test('Unconfigured service has no authorized input or sync time',async t=>{
 const call=workspace(t)
 const r=await call('ops/sync',{})
 assert.equal(r.status,503)
 assert.equal((await r.json()).disabled,true)
 assert.deepEqual(fedexConfig({STANDALONE:true},'local').missing,['FEDEX_CLIENT_ID','FEDEX_CLIENT_SECRET','FEDEX_TRACKING_NUMBERS'])
 const d=await (await call('ops/overview')).json()
 assert.equal(d.fedex.state,'disabled')
 assert.equal(d.fedex.last,null)
 assert.equal(d.stats.total,0)
 assert.deepEqual(d.parcels,[])
 assert.deepEqual(d.issues,[])
 assert.equal(fedexConfig({},'').ready,false)
})
test('Tracking cannot be seeded, replayed or queried by arbitrary number',async t=>{
 const call=workspace(t)
 for(const path of ['feed','replay','tracking','ops/drill','ops/scan'])assert.equal((await call(path,{})).status,410)
 assert.equal((await call('ops/sync',{trackingNumber:null})).status,422)
 assert.equal((await call('ops/sync',{},'viewer')).status,403)
 assert.equal((await call('ops/overview',null,null)).status,401)
})
test('Authorized metrics reflect real API execution and remain scoped',async t=>{
 const call=workspace(t)
 await call('ops/overview')
 await call('ops/sync',{})
 const metrics=await (await call('ops/metrics')).text()
 assert.match(metrics,/operations_total\{operation="overview",outcome="ok"\} 1/)
 assert.match(metrics,/operations_total\{operation="poll",outcome="unavailable"\} 1/)
 assert.doesNotMatch(metrics,/operation="(track|oauth)"/)
 assert.doesNotMatch(await (await call('ops/metrics',null,'admin',randomUUID())).text(),/operation="overview"/)
 assert.equal((await call('ops/metrics',null,'viewer')).status,403)
})
test('SSE publishes a real configuration revision without shipment events', {timeout:12000},async t=>{
 const call=workspace(t)
 const stream=await call('ops/events')
 assert.match(stream.headers.get('content-type'),/text\/event-stream/)
 const reader=stream.body.getReader(),read=async()=>new TextDecoder().decode((await reader.read()).value)
 try{
  const before=await read()
  const settings=(await (await call('ops/settings')).json()).settings
  assert.equal((await call('ops/settings',{ttl:settings.ttl})).status,200)
  const after=await read()
  assert.match(after,/data: 1-/)
  assert.notEqual(before,after)
  assert.equal((await (await call('ops/overview')).json()).stats.total,0)
 }finally{await reader.cancel()}
})
test('Browser bundle carries no provider credential, sandbox endpoint or practice controls',async t=>{
 const js=await (await serve(new Request('http://127.0.0.1/app.js'),{DB:{}},null)).text()
 assert.match(js,/Live FedEx connection unavailable/)
 assert.doesNotMatch(js,/FEDEX_CLIENT_SECRET|apis(-sandbox)?\.fedex\.com|Practice a disruption|Simulate stale status/)
})
test('Metrics key is read-only and independent from poll authorization',async t=>{
 const DB=openDB(),key=randomUUID()
 t.after(()=>DB.close())
 const env={DB,STANDALONE:true,FEDEX_SCOPE:'local',FEDEX_METRICS_TOKEN:key,FEDEX_SERVICE_TOKEN:randomUUID()}
 const call=(name,token)=>serve(new Request('http://127.0.0.1/api/ops/'+name,{
  method:name==='metrics'?'GET':'POST',headers:{'X-FedEx-Service':token,'X-DDOps':'console','Content-Type':'application/json'},body:name==='metrics'?undefined:'{}'
 }),env,null)
 assert.equal((await call('metrics',key)).status,200)
 assert.equal((await call('sync',key)).status,401)
 assert.equal((await call('metrics',env.FEDEX_SERVICE_TOKEN)).status,401)
 assert.equal((await call('sync',env.FEDEX_SERVICE_TOKEN)).status,401)
 assert.equal((await call('settings',env.FEDEX_SERVICE_TOKEN)).status,401)
})
