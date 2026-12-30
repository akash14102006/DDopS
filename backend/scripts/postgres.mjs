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
 const {port1,port2}=new MessageChannel()
 const io=new Worker(new URL('./postgres-io.mjs',import.meta.url),{
  workerData:{port:port2,url,pin,local,bootstrap},transferList:[port2],execArgv:[],env:{}
 })
 io.on('error',()=>{closed=true})
 let closed=false
 const close=()=>{closed=true;port1.close();void io.terminate()}
 function call(query,values=[]){
  if(closed)throw Error('Database unavailable')
  const flag=new Int32Array(new SharedArrayBuffer(4))
  port1.postMessage({flag,query,values})
  if(Atomics.wait(flag,0,0,12000)==='timed-out'){
   close()
   throw Error('Database response timeout')
  }
  const reply=receiveMessageOnPort(port1)?.message
  if(!reply||reply.disconnected){close();throw Error('Database unavailable')}
  if(reply.error)throw Error('Database statement refused')
  return reply
 }
 try{call('SELECT 1')}catch(err){close();throw err}
 function transaction(fn){
  call('BEGIN')
  try{
   call('SELECT pg_advisory_xact_lock(748106)')
   const value=fn()
   if(value?.then)throw Error('Synchronous transaction required')
   call('COMMIT')
   return value
  }catch(error){if(!closed)call('ROLLBACK');throw error}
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
