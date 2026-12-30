// Offline only. Never mount this tool on a request path or package it into AppSail.
import {DatabaseSync} from 'node:sqlite'
import {isAbsolute} from 'node:path'
import {statSync} from 'node:fs'
import {createInterface} from 'node:readline/promises'
import {Writable} from 'node:stream'
import {address} from './credentials.mjs'

function instant(value){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(Z|[+-]\d\d:\d\d)$/.test(value))throw Error('Expected offset')
 const date=value.slice(0,10)
 if(new Date(date).toISOString().slice(0,10)!==date||!Number.isFinite(Date.parse(value)))throw Error('Invalid date')
 return Date.parse(value)
}

export function inspectReset(file,pin,email,from,to){
 const start=instant(from),end=instant(to)
 if(end<=start||end-start>86400000)throw Error('Use at most 24 hours')
 if(!isAbsolute(file)||!statSync(file).isFile()||!/^[a-f0-9]{32}$/.test(pin||''))throw Error('Expected pinned snapshot')
 const normalized=address(email)
 const db=new DatabaseSync(file,{readOnly:true})
 try{
  db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN')
  const stores=db.prepare('SELECT id FROM bootstrap_store LIMIT 2').all()
  if(stores.length!==1||stores[0].id!==pin)throw Error('Store mismatch')
  const account=db.prepare(`SELECT CASE
    WHEN state='pending' OR NOT coalesce(verified,0) THEN 'unverified'
    WHEN state!='active' THEN 'inactive'
    WHEN password IS NULL OR length(password)=0 THEN 'no_password'
    ELSE 'verified_with_password' END AS status
    FROM accounts WHERE email=?`).get(normalized)
  // The email on an account may have changed since a job ran. Never retrieve message fields.
  const jobs=db.prepare(`SELECT CASE WHEN j.state IN ('queued','running','retry','accepted','dead','cancelled')
    THEN j.state ELSE 'unknown' END AS status, count(*) AS total
    FROM jobs j JOIN accounts a ON a.id=j.actor
    WHERE a.email=? AND j.kind='reset' AND j.created>=? AND j.created<? GROUP BY 1 ORDER BY 1`).all(normalized,start,end)
  return {snapshotAccount:account?.status??'absent',resetJobs:Object.fromEntries(jobs.map(row=>[row.status,row.total])),
   evidence:jobs.length?'retained_jobs_for_current_account':'inconclusive'}
 }finally{db.close()}
}

if(import.meta.main){
 try{
  if(process.argv.length!==5||!process.stdin.isTTY||!process.stdout.isTTY)throw Error()
  const hidden=createInterface({input:process.stdin,output:new Writable({write(_chunk,_enc,done){done()}}),terminal:true,historySize:0})
  process.stdout.write('Approved test email (hidden): ')
  let email
  try{email=(await hidden.question('')).trim()}finally{hidden.close();process.stdout.write('\n')}
  console.log(JSON.stringify(inspectReset(process.argv[2],process.env.DDOPS_WEB_STORE_ID,email,process.argv[3],process.argv[4])))
  console.log('Snapshot only. A retained job cannot identify an individual HTTP request or prove inbox delivery.')
 }catch{
  console.error('Inspection failed. Check the offline snapshot, store pin, time bounds and private terminal.')
  process.exitCode=1
 }
}
