import catalyst from 'zcatalyst-sdk-node'
import {cloudHistory,partFilter,settled} from './cloud-history.mjs'
import client from '../agents/client.cjs'

const table='DDopsRecovery'
const refuse=()=>{throw Error('Unverified Catalyst history context')}
export function appStore(req,project,key){
 // Only consume AppSail's project-bound admin context, never a browser URL or bearer token.
 if(!/^\d{10,24}$/.test(project)||req.headers['x-zc-projectid']!==project||
    req.headers['x-zc-environment']?.toLowerCase()!=='development'||
    req.headers['x-zc-project-domain']!=='api.catalyst.zoho.in')refuse()
 const app=catalyst.initialize(req,{scope:'admin'})
 if(String(app.config.projectId)!==project||app.config.projectDomain!=='api.catalyst.zoho.in')refuse()
 const query=async where=>{
  const rows=await app.zcql().executeZCQLQuery('SELECT SnapshotKey,Payload FROM '+table+' WHERE '+where)
  return rows.map(row=>row[table]??refuse())
 }
 return cloudHistory({
  async get(id){
   if(!/^[riv]1[a-f0-9]{64}$/.test(id))refuse()
   const rows=await query("SnapshotKey = '"+id+"'")
   if(rows.length>1)refuse()
   return rows.length?rows[0].Payload:null
  },
  async parts(prefix){
   const rows=await query(partFilter(prefix))
   return new Map(rows.map(row=>[row.SnapshotKey,row.Payload]))
  },
  async insert(rows){await app.datastore().table(table).insertRows(rows)}
 },key,'in:Development:'+project+':'+table)
}

// A receipt locates evidence. Only a live authenticated local grant authorizes reads.
export function archivedReport(db,connect){
 return async(req,principal,run,active)=>{
  if(!principal?.account||principal.scope!=='local'||!['admin','reviewer','jury'].includes(principal.role)||!active())return null
  const receipt=()=>db.prepare(`SELECT h.receipt,a.state FROM ai_runs a
   LEFT JOIN history_archive h ON a.id=h.run AND a.state=h.state AND h.verified IS NOT NULL
   WHERE a.id=?
     AND (a.actor=? OR a.actor='system' OR ?='admin')
     AND NOT EXISTS (SELECT 1 FROM chat_library l WHERE l.run=a.id AND l.actor IN (?,a.actor) AND l.removed=1)`)
   .bind(run,principal.actor,principal.role,principal.actor).first()
  const entry=receipt()
  if(!entry||!settled(entry.state))return null
  const store=connect(req)
  const snapshot=entry.receipt?await store.read(entry.receipt):await store.find(run,entry.state)
  const latest=receipt()
  if(!snapshot||snapshot.row.id!==run||snapshot.row.state!==entry.state||
     !active()||latest?.state!==entry.state||latest.receipt!==entry.receipt)return null
  // Never return a digest, voting capability, credentials or executable checkpoint.
  return {state:'archived',archivedState:entry.state,output:snapshot.detail.output,events:snapshot.history}
 }
}

export function historySync(db,connect,worker=client){
 const sql=(q,...p)=>db.prepare(q).bind(...p)
 let busy=false,next=0
 return async function sync(req,principal,selected,active){
  const now=Date.now()
  if((!selected&&(busy||now<next))||principal?.scope!=='local'||!principal.account||
     !['admin','reviewer','jury'].includes(principal.role)||!active?.())return
  if(!selected){busy=true;next=now+5000}
  try{
   const candidate=db.transaction(()=>{
    const r=sql(`SELECT a.id,a.state FROM ai_runs a
      LEFT JOIN history_archive h ON h.run=a.id AND h.state=a.state
      WHERE a.state NOT IN ('running','queued','submitting','interrupted')
        AND (? IS NULL OR a.id=?) AND h.verified IS NULL AND COALESCE(h.due,0)<=? AND COALESCE(h.attempts,0)<6
        AND (a.actor=? OR a.actor='system' OR ?='admin')
        AND NOT EXISTS (SELECT 1 FROM chat_library l WHERE l.run=a.id AND l.actor IN (?,a.actor) AND l.removed=1)
      ORDER BY a.created DESC,a.id LIMIT 1`,selected,selected,now,principal.actor,principal.role,principal.actor).first()
    if(!r)return
    const lease=sql(`INSERT INTO history_archive(run,state,attempted,attempts,due) VALUES(?,?,?,1,?)
     ON CONFLICT(run,state) DO UPDATE SET attempts=attempts+1,attempted=excluded.attempted,due=excluded.due
     RETURNING attempts`,r.id,r.state,now,now+90000).first()
    return {...r,attempt:lease.attempts}
   })
   if(!candidate)return
   const {id,state,attempt}=candidate
   const ownsLease=()=>active()&&sql(`SELECT 1 FROM ai_runs a JOIN history_archive h ON h.run=a.id AND h.state=a.state
    WHERE a.id=? AND a.state=? AND h.verified IS NULL AND h.attempts=? AND h.attempted=? AND h.due>?
      AND (a.actor=? OR a.actor='system' OR ?='admin')
      AND NOT EXISTS (SELECT 1 FROM chat_library l WHERE l.run=a.id AND l.actor IN (?,a.actor) AND l.removed=1)`,
    id,state,attempt,now,Date.now(),principal.actor,principal.role,principal.actor).first()
   try{
    if(!settled(state))refuse()
    const archive=connect(req)
    let detail,history,result
    try{
     detail=await worker.detail(id)
     if(detail.id!==id||detail.state!==state)refuse()
     if(!ownsLease())return
     history=await worker.history(id)
    }catch(error){
     // A recycled worker can lose a run after the cloud commit but before the local receipt.
     if(error?.status!==404)throw error
     history=[]
    }
    // Older workers return an empty event list if the run disappears between reads.
    if(!ownsLease())return
    if(Array.isArray(history)&&history.length===0){
     result=await archive.reconcile(id,state,()=>!!ownsLease())
     if(!result)refuse()
    }else{
     const row={id,created:detail.created,state,kind:detail.kind}
     result=await archive.publish({row,detail,history})
    }
    db.transaction(()=>{
     if(ownsLease())sql('UPDATE history_archive SET receipt=?,verified=? WHERE run=? AND state=?',result.id,Date.now(),id,state).run()
    })
   }catch{
    const changes=sql(`UPDATE history_archive SET due=? + (30000 << attempts)
     WHERE run=? AND state=? AND attempts=? AND attempted=? AND verified IS NULL`,Date.now(),id,state,attempt,now).run().meta.changes
    if(changes)console.warn('Cloud history pending verification')
   }
  }finally{if(!selected)busy=false}
 }
}

export function hostedHistory(db,env){
 const key=Buffer.from(env.DDOPS_HISTORY_KEY||'','base64')
 if(key.length!==32||!/^\d{10,24}$/.test(env.DDOPS_HISTORY_PROJECT||''))refuse()
 const connect=req=>appStore(req,env.DDOPS_HISTORY_PROJECT,key)
 return {sync:historySync(db,connect),read:archivedReport(db,connect)}
}
