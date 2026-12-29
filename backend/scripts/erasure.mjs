import {randomUUID} from 'node:crypto'

export function queueErasure(run,id){
 run('UPDATE analytics_erasure SET requested=? WHERE actor=? AND requested IS NULL',Date.now(),id)
 run("UPDATE jobs SET state='cancelled' WHERE actor=? AND kind='analytics' AND state IN ('queued','retry','running')",id)
 run('DELETE FROM product_events WHERE actor=?',id)
}

// Manual processor review on the database host. A ticket reference is an operator attestation.
export function confirmErasure(db,id,receipt,env=process.env){
 if(env.DDOPS_LEGAL_HOLD==='1')throw Error('Legal hold')
 if(typeof receipt!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{5,63}$/.test(receipt))throw Error('Provide a ticket reference only')
 db.transaction(()=>{
  const row=db.prepare('UPDATE analytics_erasure SET confirmed=?,subject=NULL,receipt=? WHERE id=? AND requested IS NOT NULL AND confirmed IS NULL RETURNING scope').bind(Date.now(),receipt,id).first()
  if(!row)throw Error('No pending request')
  db.prepare("INSERT INTO security_events(at,actor,scope,action,result,request_id) VALUES(?,NULL,?,'vendor_receipt','manual',?)").bind(Date.now(),row.scope,id).run()
 })
}

if(import.meta.main){
 if(!process.stdin.isTTY||process.env.NODE_ENV==='production')throw Error('Local interactive review only')
 try{process.loadEnvFile('.env')}catch(e){if(e.code!=='ENOENT')throw e}
 const {openDB}=await import('./sqlite.mjs')
 const {createInterface}=await import('node:readline/promises')
 const db=openDB('data/ddops.db')
 const prompt=createInterface({input:process.stdin,output:process.stdout})
 try{
  const rows=db.prepare('SELECT id,subject,requested FROM analytics_erasure WHERE requested IS NOT NULL AND confirmed IS NULL ORDER BY requested LIMIT 50').bind().all().results
  console.table(rows.map(r=>({...r,requested:new Date(r.requested).toISOString()})))
  if(rows.length){
   const id=(await prompt.question('Record a verified PostHog deletion receipt for ID (blank to stop): ')).trim()
   if(id&&rows.some(r=>r.id===id)){
    const receipt=(await prompt.question('Vendor ticket reference (no personal information): ')).trim()
    if(await prompt.question('Type CONFIRMED only after checking the provider response: ')==='CONFIRMED')confirmErasure(db,id,receipt)
   }
  }
 }finally{prompt.close();db.close()}
}
