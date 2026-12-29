// Preserve the source schema, row IDs and committed WAL data before any migration.
import {DatabaseSync,backup} from 'node:sqlite'
import {closeSync,openSync,statSync,lstatSync} from 'node:fs'
import {resolve} from 'node:path'

function inspect(db,expected){
 if(db.prepare('PRAGMA quick_check').get()?.quick_check!=='ok')throw Error('Database integrity check failed')
 const tables=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(row=>row.name)
 if(!tables.includes('migrations'))throw Error('Missing DDopS migration ledger')
 let pin=null
 if(tables.includes('bootstrap_store')){
  const rows=db.prepare('SELECT id FROM bootstrap_store').all()
  if(rows.length!==1||!/^[0-9a-f]{32}$/.test(rows[0].id))throw Error('Invalid store identity')
  pin=rows[0].id
 }
 if(expected!==undefined&&expected!==pin)throw Error('Store identity mismatch')
 return {pin,tables}
}

export async function preserve(source,destination,expected){
 if(!source||!destination||!statSync(source).isFile())throw Error('Expected a database and fresh destination')
 const path=resolve(destination)
 const db=new DatabaseSync(resolve(source),{readOnly:true})
 try{
  const before=inspect(db,expected)
  // Atomic creation rejects existing files, symlinks and competing backup writers.
  for(const suffix of ['-wal','-shm','-journal']){
   if(lstatSync(path+suffix,{throwIfNoEntry:false}))throw Error('Destination has existing SQLite sidecars')
  }
  closeSync(openSync(path,'wx',0o600))
  await backup(db,path)
  const copy=new DatabaseSync(path,{readOnly:true})
  try{
   const after=inspect(copy,before.pin)
   if(JSON.stringify(after.tables)!==JSON.stringify(before.tables))throw Error('Schema changed during backup')
   return {tables:after.tables.length,pinned:!!after.pin}
  }finally{copy.close()}
 }finally{db.close()}
}

if(import.meta.main){
 process.umask(0o077)
 try{
  const hosted=process.env.DDOPS_CATALYST==='1'
  if(hosted&&(!process.env.DB_FILE||!process.env.DDOPS_WEB_STORE_ID))throw Error('Missing hosted store configuration')
  const result=await preserve(process.env.DB_FILE||'data/ddops.db',process.argv[2],process.env.DDOPS_WEB_STORE_ID)
  console.log('Verified SQLite backup.',result.tables,'tables.',result.pinned?'Store identity matched.':'Legacy database without a store pin.')
 }catch{
  console.error('Backup not verified. Check store identity, source integrity and fresh output path. Keep any incomplete output separate.')
  process.exitCode=1
 }
}
