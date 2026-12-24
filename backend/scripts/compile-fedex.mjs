import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const bytes=readFileSync(process.argv[2]||'contracts/track.json')
const source=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''))
const schemas=source.components.schemas
const route='/track/v1/trackingnumbers'
const op=source.paths[route].post
const production=source.servers.find(s=>s.url==='https://apis.fedex.com')
assert(production&&source.openapi.startsWith('3.0.')&&op.operationId==='Track by Tracking Number')
let refs=0
function visit(x){
 if(!x||typeof x!=='object')return
 if(x.$ref){
  assert(x.$ref.startsWith('#/components/schemas/')&&Object.hasOwn(schemas,x.$ref.split('/').pop()))
  refs++
 }
 Object.values(x).forEach(visit)
}
visit(source)
const definitions={}
function compact(schema){
 const out={}
 for(const [k,v] of Object.entries(schema)){
  if(['description','example','xml','title','deprecated'].includes(k))continue
  if(k==='$ref'){
   out.ref=v.split('/').pop()
   if(!Object.hasOwn(definitions,out.ref)){
    definitions[out.ref]=null
    definitions[out.ref]=compact(schemas[out.ref])
   }
  }else if(k==='properties')out.properties=Object.fromEntries(Object.entries(v).map(([key,s])=>[key,compact(s)]))
  else if(k==='items')out.items=compact(v)
  else if(['allOf','oneOf'].includes(k))out[k]=v.map(compact)
  else if(['type','required','enum','format'].includes(k))out[k]=v
  else throw Error('Review unsupported schema keyword '+k)
 }
 if(out.type)assert(['object','array','number','integer','boolean','string'].includes(out.type),out.type)
 if(out.format)assert(['int32','double'].includes(out.format))
 return out
}
const contract={endpoint:production.url+route,request:compact(op.requestBody.content['application/json'].schema),
 headers:op.parameters.map(({name,required,schema})=>({name,required,schema:compact(schema)})),
 responses:Object.fromEntries(Object.entries(op.responses).map(([code,v])=>[code,compact(v.content['application/json'].schema)])),definitions,
 codes:[...new Set(JSON.stringify(source).match(/\b[A-Z][A-Z_]+(?:\.[A-Z_]+)+\b/g))].sort(),
 audit:{sha256:createHash('sha256').update(bytes).digest('hex'),paths:Object.keys(source.paths),schemas:Object.keys(schemas).length,refs}}
writeFileSync('contracts/fedex.json',JSON.stringify(contract,null,2)+'\n')
console.log({operations:contract.audit.paths.length,schemas:contract.audit.schemas,refs,reachable:Object.keys(definitions).length,codes:contract.codes.length,statuses:Object.keys(contract.responses)})
