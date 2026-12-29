import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {writeFileSync,mkdtempSync,rmSync,existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {openDB} from '../scripts/sqlite.mjs'
import {preserve} from '../scripts/backup.mjs'

function paths(t){
 const directory=mkdtempSync(join(tmpdir(),'ddops-preserve-'))
 t.after(()=>rmSync(directory,{recursive:true,force:true}))
 return [join(directory,'primary.db'),join(directory,'copy.db')]
}

test('Backup preserves a pre-migration schema, committed WAL changes and original row IDs',async t=>{
 const [source,dest]=paths(t)
 using db=new DatabaseSync(source)
 db.exec(`PRAGMA journal_mode=WAL;
  CREATE TABLE migrations(name TEXT PRIMARY KEY);
  INSERT INTO migrations VALUES('0000_init.sql');
  CREATE TABLE history(message TEXT);
  INSERT INTO history(rowid,message) VALUES(33,'committed');`)
 const original=readFileSync(source)
 const status=await preserve(source,dest)
 assert.equal(status.pinned,false)
 assert.deepEqual(readFileSync(source),original)
 for(const path of [source,dest]){
  const view=new DatabaseSync(path,{readOnly:true})
  try{
   assert.equal(view.prepare("SELECT rowid FROM history WHERE message='committed'").get().rowid,33)
   assert.equal(view.prepare('SELECT COUNT(*) n FROM migrations').get().n,1)
   assert.equal(view.prepare("SELECT 1 FROM sqlite_schema WHERE name='accounts'").get(),undefined)
  }finally{view.close()}
 }
})

test('Wrong pins, repeated writes and racing writers cannot replace a prior backup',async t=>{
 const [source,dest]=paths(t)
 const db=openDB(source)
 const pin=db.prepare('SELECT id FROM bootstrap_store').bind().first().id
 db.close()
 await assert.rejects(preserve(source,dest,'wrong'),/identity mismatch/)
 assert.equal(existsSync(dest),false)
 const stale=dest+'.old'
 writeFileSync(stale+'-wal','previous contents')
 await assert.rejects(preserve(source,stale,pin),/existing SQLite sidecars/)
 assert.equal(existsSync(stale),false)
 const attempts=await Promise.allSettled([preserve(source,dest,pin),preserve(source,dest,pin)])
 assert.equal(attempts.filter(a=>a.status==='fulfilled'&&a.value.pinned).length,1)
 const bytes=readFileSync(dest)
 await assert.rejects(preserve(source,dest,pin))
 assert.deepEqual(readFileSync(dest),bytes)
 await assert.rejects(preserve(source,source,pin))
})
