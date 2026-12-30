// Keep the existing synchronous transaction boundary on one dedicated connection.
// This is opt-in staging support. A disconnected transaction is never replayed.
import {Worker,MessageChannel,receiveMessageOnPort} from 'node:worker_threads'

export function openPostgres(env,monitor,bootstrap=false){
 const url=bootstrap?env.DDOPS_BOOTSTRAP_POSTGRES:env.DDOPS_WEB_POSTGRES
 const pin=env.DDOPS_WEB_STORE_ID
 if(env.DDOPS_MIGRATION_URL||env.DDOPS_WORKER_POSTGRES||
    (bootstrap?env.DDOPS_WEB_POSTGRES:env.DDOPS_BOOTSTRAP_POSTGRES))throw Error('Mixed database roles')
 if(!url||!/^[0-9a-f]{32}$/.test(pin||''))throw Error('Web connection and installation pin required')
 const local=env.NODE_ENV==='test'&&!env.X_ZOHO_CATALYST_LISTEN_PORT&&env.DDOPS_CATALYST!=='1'
 let closed=false,io,port1,inside=false,retryAt=0
 function disconnect(){
  port1?.close()
  if(io)void io.terminate()
  io=port1=undefined
  retryAt=Date.now()+500
 }
 function start(){
  const channel=new MessageChannel()
  port1=channel.port1
  const next=new Worker(new URL('./postgres-io.mjs',import.meta.url),{
   workerData:{port:channel.port2,url,pin,local,bootstrap},transferList:[channel.port2],execArgv:[],env:{}
  })
  io=next
  next.on('error',()=>{if(io===next)disconnect()})
  next.on('exit',()=>{if(io===next)disconnect()})
 }
 const close=()=>{closed=true;disconnect()}
 function call(query,values=[]){
  if(closed)throw Error('Database unavailable')
  // Never retry a statement. Only the next independent operation may open
  // a fresh channel, which revalidates the installation and role.
  if(!io){
   if(inside||Date.now()<retryAt)throw Error('Database unavailable')
   start()
  }
  const flag=new Int32Array(new SharedArrayBuffer(4))
  port1.postMessage({flag,query,values})
  if(Atomics.wait(flag,0,0,12000)==='timed-out'){
   disconnect()
   throw Error('Database response timeout')
  }
  const reply=receiveMessageOnPort(port1)?.message
  if(!reply||reply.disconnected){disconnect();throw Error('Database unavailable')}
  if(reply.error)throw Error('Database statement refused')
  return reply
 }
 try{call('SELECT 1')}catch(err){close();throw err}
 function transaction(fn){
  if(inside)throw Error('Nested transaction refused')
  call('BEGIN')
  inside=true
  try{
   call('SELECT pg_advisory_xact_lock(748106)')
   const value=fn()
   if(value?.then)throw Error('Synchronous transaction required')
   call('COMMIT')
   return value
  }catch(error){
   if(io)try{call('ROLLBACK')}catch{disconnect()}
   throw error
  }finally{inside=false}
 }
 return {
  transaction,close,
  prepare(query){return {bind(...values){
   const run=()=>monitor?monitor.database('postgres.statement',()=>call(query,values)):call(query,values)
   return {first:()=>run().rows[0],all:()=>({results:run().rows}),run:()=>({meta:{changes:run().count}})}
  }}},
  batch:ops=>transaction(()=>ops.map(op=>op.run()))
 }
}
