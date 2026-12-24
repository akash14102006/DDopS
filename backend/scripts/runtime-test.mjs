import {Miniflare} from 'miniflare'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const mf=new Miniflare({workers:[{config:{name:'test',manifest:{mainModule:'index.js',modules:{'index.js':{type:'esm',contents:readFileSync('dist/server/index.js','utf8')}}},compatibilityDate:'2026-06-01',env:{DB:{type:'d1',name:'test'}}}}]})
try{
 const db=await mf.getD1Database('DB')
 for(const file of readdirSync('drizzle').sort())for(const sql of readFileSync('drizzle/'+file,'utf8').split('--> statement-breakpoint'))await db.prepare(sql.trim()).run()
 for(const [path,data,status] of [['overview',null,200],['settings',null,200],['sync',{},503],['metrics',null,200],['overview',null,200]]){
  const r=await mf.dispatchFetch('https://internal.example/api/ops/'+path,{method:data?'POST':'GET',headers:{'oai-authenticated-user-id':'worker-test','Content-Type':'application/json','X-DDOps':'console'},body:data?JSON.stringify(data):undefined})
  console.log(path,r.status)
  assert.equal(r.status,status)
  if(path==='overview')assert.equal((await r.json()).fedex.state,'disabled')
  else if(path==='metrics')assert.match(await r.text(),/outcome="unavailable"/)
  else await r.text()
 }
} finally {await mf.dispose()}
