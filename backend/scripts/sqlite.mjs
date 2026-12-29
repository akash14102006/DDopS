import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync,realpathSync,statSync} from 'node:fs'
import {isAbsolute,relative,sep} from 'node:path'

// Fail before migrations can turn a missing mount into a new identity store.
export function hostedDatabase(env,root,monitor){
 if(!isAbsolute(env.DB_FILE||'')||!(/^[a-f0-9]{32}$/.test(env.DDOPS_WEB_STORE_ID||'')))
  throw Error('Expected an existing external DDopS database and store identity')
 const path=realpathSync(env.DB_FILE)
 const location=relative(realpathSync(root),path)
 if((!location.startsWith('..'+sep)&&!isAbsolute(location))||!statSync(path).isFile())
  throw Error('Refusing application-local account storage')
 // Open the existing file once. Validate and migrate on that same connection.
 const check=new DatabaseSync(path)
 try{
  const pinned=check.prepare('SELECT id FROM bootstrap_store').all()
  if(pinned.length!==1||pinned[0].id!==env.DDOPS_WEB_STORE_ID||
     check.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('Unrecognized account database')
  for(const table of ['accounts','ai_runs','ai_votes','admin_bootstrap','run_access'])
   check.prepare('SELECT 1 FROM '+table+' LIMIT 0').get()
  return migrate(check,monitor)
 }catch(error){check.close();throw error}
}
export function openDB(path=':memory:',monitor){
 return migrate(new DatabaseSync(path),monitor)
}
function migrate(s,monitor){
 s.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)')
 for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort()){
  s.exec('BEGIN IMMEDIATE')
  try{
   // A second process can have applied the migration while we waited for the writer.
   if(!s.prepare('SELECT name FROM migrations WHERE name=?').get(name)){
    s.exec(readFileSync('drizzle/'+name,'utf8'))
    s.prepare('INSERT INTO migrations VALUES(?)').run(name)
   }
   s.exec('COMMIT')
  }
  catch(e){s.exec('ROLLBACK');throw e}
 }
 return wrapDB(s,monitor)
}
export function wrapDB(s,monitor,readOnly=false){
 const observe=(name,fn)=>monitor?monitor.database(name,fn):fn()
 return {
  transaction(fn){
   s.exec(readOnly?'BEGIN':'BEGIN IMMEDIATE')
   try{const result=fn();if(result?.then)throw Error('Transaction must be synchronous');s.exec('COMMIT');return result}
   catch(e){s.exec('ROLLBACK');throw e}
  },
  prepare(sql){return {bind(...args){
   const q=()=>s.prepare(sql)
   return {first:()=>observe('sqlite.read',()=>q().get(...args)),all:()=>observe('sqlite.read',()=>({results:q().all(...args)})),run:()=>observe('sqlite.write',()=>({meta:{changes:Number(q().run(...args).changes)}}))}
  }}},
  batch(ops){return observe('sqlite.batch',()=>{
   s.exec('BEGIN IMMEDIATE')
   try{const results=ops.map(op=>op.run());s.exec('COMMIT');return results}
   catch(e){s.exec('ROLLBACK');throw e}
  })},close:()=>s.close(),backup:out=>s.prepare('VACUUM INTO ?').run(out)
 }
}
