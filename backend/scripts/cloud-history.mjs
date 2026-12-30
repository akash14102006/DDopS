// This store contains immutable evidence copies, never login grants or executable checkpoints.
import {createCipheriv,createDecipheriv,createHmac,hkdfSync,randomBytes} from 'node:crypto'
import {gzipSync,gunzipSync} from 'node:zlib'
import {isDeepStrictEqual} from 'node:util'

const fail=()=>{throw Error('Cloud history validation failed')}
const maxBytes=4*1024*1024, chunk=9000, maxChunks=40
const states=new Set(['awaiting_review','complete','evidence_only','approve','reject','send_back','failed','cancelled'])
export const settled=state=>states.has(state)
export function validateRecord(r){
 const {row,detail,history}=r??{}
 if(!/^[0-9a-f]{32}$/.test(row?.id)||!states.has(row.state)||row.id!==detail?.id||
    row.state!==detail.state||row.kind!==detail.kind||row.created!==detail.created||
    !Array.isArray(history)||history.some((e,i)=>e.run!==row.id||!Number.isSafeInteger(e.seq)||
    (i>0&&history[i-1].seq>=e.seq)))fail()
 if(row.state==='awaiting_review'&&(!detail.output?.report||!history.some(e=>e.node==='reporter')))fail()
 return r
}

// Both the operator and AppSail use the Catalyst ZCQL prefix wildcard.
export function partFilter(prefix){
 if(!/^p1[a-f0-9]{32}$/.test(prefix))fail()
 return "SnapshotKey LIKE '"+prefix+"*' LIMIT 41"
}

export function cloudHistory(storage,key,scope){
 if(!Buffer.isBuffer(key)||key.length!==32||!scope)fail()
 const derive=label=>Buffer.from(hkdfSync('sha256',key,scope,label,32))
 const enc=derive('DDopS history v1'),mac=derive('DDopS identity v1')
 const address=bytes=>'r1'+createHmac('sha256',mac).update(bytes).digest('hex')
 async function read(id){
  if(!/^r1[a-f0-9]{64}$/.test(id))fail()
  const value=await storage.get(id)
  if(value===null)return null
  let data=value
  if(value.startsWith('parts:')){
   const [,prefix,n]=value.split(':')
   if(!/^p1[a-f0-9]{32}$/.test(prefix)||!/^\d+$/.test(n)||+n<2||+n>maxChunks)fail()
   const parts=await storage.parts(prefix)
   if(parts.size!==+n)fail()
   data=Array.from({length:+n},(_,i)=>parts.get(prefix+'x'+i)??fail()).join('')
  }
  if(!/^[a-zA-Z0-9_-]+$/.test(data)||data.length>maxChunks*chunk)fail()
  const bytes=Buffer.from(data,'base64url')
  if(bytes.length<=28||bytes.toString('base64url')!==data)fail()
  const cipher=createDecipheriv('aes-256-gcm',enc,bytes.subarray(0,12))
  cipher.setAAD(Buffer.from(id))
  cipher.setAuthTag(bytes.subarray(12,28))
  const plain=gunzipSync(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]),{maxOutputLength:maxBytes})
  if(address(plain)!==id)fail()
  return validateRecord(JSON.parse(plain))
 }
 // A unique, opaque claim fences conflicting writers without making an incomplete
 // report visible. A retry with the same content can resume an interrupted publish.
 async function reserve(slot,id){
  try{await storage.insert([{SnapshotKey:slot,Payload:id}])}
  catch{
   // An existing unique claim or a lost acknowledgement both require readback.
  }
  if(await storage.get(slot)!==id)fail()
 }
 async function save(record,slot){
  const json=Buffer.from(JSON.stringify(validateRecord(record)))
  if(!record.history.length)fail()
  if(json.length>maxBytes)fail()
  const id=address(json)
  const prior=await read(id)
  if(prior){
   if(!isDeepStrictEqual(prior,record))fail()
   if(slot)await reserve(slot,id)
   return {id,created:false}
  }
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',enc,iv)
  cipher.setAAD(Buffer.from(id))
  const payload=Buffer.concat([cipher.update(gzipSync(json)),cipher.final()])
  let body=Buffer.concat([iv,cipher.getAuthTag(),payload]).toString('base64url')
  if(body.length>chunk*maxChunks)fail()
  if(slot)await reserve(slot,id)
  if(body.length>chunk){
   const prefix='p1'+randomBytes(16).toString('hex')
   const pieces=Array.from({length:Math.ceil(body.length/chunk)},(_,i)=>({
    SnapshotKey:prefix+'x'+i,Payload:body.slice(i*chunk,(i+1)*chunk)
   }))
   await storage.insert(pieces)
   const stored=await storage.parts(prefix)
   if(pieces.some(x=>stored.get(x.SnapshotKey)!==x.Payload))fail()
   body='parts:'+prefix+':'+pieces.length
  }
  // Publish only after all chunks exist. A duplicate write must match the stored bytes.
  let created=true
  try{await storage.insert([{SnapshotKey:id,Payload:body}])}
  catch{created=false}
  if(!isDeepStrictEqual(await read(id),record))fail()
  return {id,created}
 }
 // Published pointers are shared by cold readers without copying local session or review state.
 function lookup(run,state){
  if(!/^[a-f0-9]{32}$/.test(run)||!settled(state))fail()
  return 'i1'+createHmac('sha256',mac).update('lookup-v1:'+run+':'+state).digest('hex')
 }
 async function indexedRecord(run,state){
  const id=await storage.get(lookup(run,state))
  if(id===null)return null
  const evidence=await read(id)
  if(evidence?.row.id!==run||evidence.row.state!==state)fail()
  return {id,evidence}
 }
 async function find(run,state){
  return (await indexedRecord(run,state))?.evidence??null
 }
 // Complete an interrupted publication only after authenticating every evidence chunk.
 // This path can insert the missing index, never an evidence row or a new claim.
 async function reconcile(run,state,authorized){
  const current=await indexedRecord(run,state)
  if(current)return current
  const pointer=lookup(run,state)
  const id=await storage.get('v1'+pointer.slice(2))
  if(id===null)return null
  const record=await read(id)
  if(!record||record.row.id!==run||record.row.state!==state||!record.history.length)fail()
  if(authorized()!==true)return null
  await index(pointer,id,record)
  return {id,evidence:record}
 }
 async function publish(record){
  const {id,state}=validateRecord(record).row
  const pointer=lookup(id,state)
  const existing=await storage.get(pointer)
  if(existing!==null){
   if(!isDeepStrictEqual(await read(existing),record))fail()
   return {id:existing,created:false,indexed:false}
  }
  const result=await save(record,'v1'+pointer.slice(2))
  return {...result,indexed:await index(pointer,result.id,record)}
 }
 async function index(pointer,address,record){
  let indexed=true
  try{await storage.insert([{SnapshotKey:pointer,Payload:address}])}
  catch{
   if(await storage.get(pointer)!==address)fail()
   indexed=false
  }
  if(!isDeepStrictEqual(await find(record.row.id,record.row.state),record))fail()
  return indexed
 }
 async function restore(){
  const records=[]
  for(const id of await storage.keys()){
   const record=await read(id)
   if(!record)fail()
   records.push(record)
  }
  return records
 }
 return {save,read,restore,publish,find,reconcile}
}
