import {workerData} from 'node:worker_threads'
import pg from 'pg'

const {url,pin,port,local,bootstrap}=workerData
let client,dead=false,changes=0
async function connect(){
 const target=new URL(url)
 const role=bootstrap?'ddops_web_bootstrap':'ddops_web_app'
 if(!['postgres:','postgresql:'].includes(target.protocol)||target.username!==role||target.hostname.includes('-pooler.')||
    target.search||target.hash||!target.hostname||!target.password)throw Error()
 const loopback=local&&target.hostname==='127.0.0.1'
 const db=new pg.Client({connectionString:url,ssl:loopback?false:{rejectUnauthorized:true},
  connectionTimeoutMillis:4500,statement_timeout:7000,lock_timeout:3000,
  idle_in_transaction_session_timeout:10000,application_name:'ddops-web'})
 db.on('error',()=>{dead=true})
 await db.connect()
 await db.query('SET search_path TO ddops_web')
 const check=await db.query('SELECT version,pin FROM installation')
 const store=await db.query('SELECT id FROM bootstrap_store')
 if(check.rowCount!==1||check.rows[0].version!==1||check.rows[0].pin!==pin||
    store.rowCount!==1||store.rows[0].id!==pin)throw Error()
 return db
}
pg.types.setTypeParser(20,v=>{
 const number=Number(v)
 if(!Number.isSafeInteger(number))throw Error('Unsafe integer')
 return number
})
// Convert only the internal prepared statement syntax. Parameters remain bound.
function dialect(query){
 let n=0
 const ignore=/^INSERT OR IGNORE INTO /i.test(query)
 const link=/^INSERT OR REPLACE INTO account_links /i.test(query)
 let sql=query.replace(/^INSERT OR (IGNORE|REPLACE) INTO /i,'INSERT INTO ')
  .replace(/changes\(\)/gi,String(changes))
  .replace(/round\(avg\(latency_ms\),3\)/gi,'round(avg(latency_ms)::numeric,3)::double precision')
  .replace(/\bIS \?/gi,'IS NOT DISTINCT FROM ?')
  .replace(/\bjson_extract\(([\w.]+),'\$\.([\w.]+)'\)/gi,(_,col,key)=>
    '('+col+"::jsonb #>> '{"+key.replaceAll('.',',')+"}')"+(['tokens','elapsed','ms','n'].includes(key)?'::double precision':''))
  .replace(/\bSET count=count\+/gi,'SET count=limits.count+')
  .replace(/'([^']|'')*'|\?/g,part=>part==='?'?'$'+(++n):part)
 if(ignore)sql+=' ON CONFLICT DO NOTHING'
 if(link)sql+=' ON CONFLICT(actor,purpose) DO UPDATE SET proof=excluded.proof,target=excluded.target,expires=excluded.expires'
 return sql
}
port.on('message',async({flag,query,values})=>{
 try{
  if(dead)throw Error()
  client??=await connect()
  const result=await client.query(dialect(query),values)
  if(['INSERT','UPDATE','DELETE'].includes(result.command))changes=result.rowCount
  port.postMessage({rows:result.rows,count:result.rowCount})
 }catch(e){
  if(!client||!e.code||/^(08|57P|ECONN)/.test(e.code))dead=true
  port.postMessage({error:true,disconnected:dead})
 }finally{
  Atomics.store(flag,0,1)
  Atomics.notify(flag,0)
 }
})
