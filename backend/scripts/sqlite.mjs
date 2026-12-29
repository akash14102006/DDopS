import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
export function openDB(path=':memory:',monitor){
 const s=new DatabaseSync(path)
 s.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)')
 for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort()){
  if(s.prepare('SELECT name FROM migrations WHERE name=?').get(name))continue
  s.exec('BEGIN IMMEDIATE')
  try{s.exec(readFileSync('drizzle/'+name,'utf8'));s.prepare('INSERT INTO migrations VALUES(?)').run(name);s.exec('COMMIT')}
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
