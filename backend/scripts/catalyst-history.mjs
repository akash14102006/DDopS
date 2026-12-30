// Operator CLI only. Run in the initialized DDopS Catalyst directory.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {cloudHistory,partFilter,settled} from './cloud-history.mjs'

const require=createRequire(import.meta.url)
const table='DDopsRecovery'
const host='https://ddopsagent-50049432039.development.catalystappsail.in'
const refuse=()=>{throw Error('Recovery preflight failed')}

export async function connect(key){
 const projects=JSON.parse(readFileSync('.catalystrc','utf8')).projects.filter(p=>p.name==='DDopS')
 if(projects.length!==1||!/^\d+$/.test(projects[0].id))refuse()
 const project=projects[0].id
 const lib=join(process.env.APPDATA,'npm','node_modules','zcatalyst-cli','lib')
 const z=path=>require(join(lib,path)).default
 process.env.CATALYST_ACTIVE_DC='in'
 if(require(join(lib,'util_modules/dc')).getActiveDC()!=='in')refuse()
 await z('command_needs/auth')()
 const opts={env:'Development',maxRetry:0,resolveOnError:true,printError:false,
  log:{skipReqBody:true,skipRespBody:true,skipQuery:true}}
 const info=await new (z('endpoints/lib/project'))(opts).getProject(project)
 const apps=await new (z('endpoints/lib/appsail'))(project,opts).getAllAppsails()
 if(info.project_name!=='DDopS'||info.env_details.length!==1||info.env_details[0].env_name!=='Development'||
    !apps.some(a=>a.name==='ddopsagent'&&a.url===host))refuse()
 async function call(verb,path,body){
  const r=await new (z('internal/api'))(opts)[verb]('/baas/v1/project/'+project+path,body?{body}:{})
  if(r.body?.status!=='success')refuse()
  return r.body.data
 }
 const t=(await call('get','/table')).find(t=>t.table_name===table)
 if(!t||!/^\d+$/.test(t.table_id))refuse()
 const path='/table/'+t.table_id
 const fields=await call('get',path+'/column')
 if(!fields.some(x=>x.column_name==='SnapshotKey'&&x.is_unique===true)||
    !fields.some(x=>x.column_name==='Payload'&&x.data_type==='text'))refuse()
 async function query(cols,clause){
  const rows=await call('post','/query',{query:'SELECT '+cols+' FROM '+table+' '+clause})
  return rows.map(r=>r[table]??refuse())
 }
 const storage={
  async get(id){
   if(!/^[riv]1[a-f0-9]{64}$/.test(id))refuse()
   const rows=await query('SnapshotKey,Payload',"WHERE SnapshotKey = '"+id+"' LIMIT 2")
   if(!rows.length)return null
   if(rows.length!==1||rows[0].SnapshotKey!==id)refuse()
   return rows[0].Payload
  },
  async keys(){
   const ids=[]
   // ZCQL v1 uses * for LIKE. Use row IDs for pagination without offset ambiguity.
   let cursor=''
   do{
    const after=cursor?' AND ROWID > '+cursor:''
    const page=await query('ROWID,SnapshotKey',"WHERE SnapshotKey LIKE 'r1*'"+after+" ORDER BY ROWID ASC LIMIT 100")
    if(!page.length)break
    for(const item of page){
     if(!/^\d+$/.test(item.ROWID)||(cursor&&BigInt(item.ROWID)<=BigInt(cursor)))refuse()
     ids.push(item.SnapshotKey)
     cursor=item.ROWID
    }
    if(page.length<100)break
   }while(true)
   if(new Set(ids).size!==ids.length)refuse()
   return ids
  },
  async parts(prefix){
   const rows=await query('SnapshotKey,Payload','WHERE '+partFilter(prefix))
   return new Map(rows.map(r=>[r.SnapshotKey,r.Payload]))
  },
  async insert(rows){
   if(!rows.length||rows.length>40)refuse()
   await call('post',path+'/row',rows)
  }
 }
 return cloudHistory(storage,key,'in:Development:'+project+':'+table)
}

// Compare a trusted operator backup with independent cloud reads and the live worker.
// Never emit account identifiers, prompts, report data, bearer tokens or raw run IDs.
export async function inspectCoverage(history,backup,live){
 if(!Array.isArray(backup)||!backup.length||!Array.isArray(live))refuse()
 const key=r=>r.id+':'+r.state
 const restored=await history.restore()
 const byVersion=new Map()
 for(const record of restored){
  const {id,state}=record.row
  if(byVersion.has(key(record.row))||!isDeepStrictEqual(await history.find(id,state),record))refuse()
  byVersion.set(key(record.row),record)
 }
 if(backup.some(r=>!isDeepStrictEqual(byVersion.get(key(r.row)),r)))refuse()
 const original=row=>createHash('sha256').update(row.id).digest('hex').startsWith('447a995f9a89')
 const all=[...live,...restored.map(r=>r.row)]
 if(all.some(r=>!/^([a-f0-9]{32})$/.test(r.id)||!Number.isFinite(Date.parse(r.created))))refuse()
 const visible=new Set(live.map(r=>r.id))
 const eligible=live.filter(r=>settled(r.state))
 return {verified:restored.length,matched:backup.length,indexed:byVersion.size,
  events:restored.reduce((n,r)=>n+r.history.length,0),visible:live.length,
  windowFull:live.length>=100,missingFromWindow:new Set(restored.filter(r=>!visible.has(r.row.id)).map(r=>r.row.id)).size,
  pendingCapture:eligible.filter(r=>!byVersion.has(key(r))).length,
  knownOriginal:all.some(original),beforeFirstLoss:new Set(all.filter(r=>Date.parse(r.created)<Date.parse('2026-12-29T19:16:33Z')).map(r=>r.id)).size}
}

async function main(mode){
 if(process.stdin.isTTY||process.stdout.isTTY||!['save','verify','restore','capture','index','check-index','inspect'].includes(mode))refuse()
 const input=JSON.parse(readFileSync(0,'utf8'))
 const key=Buffer.from(input.key,'base64')
 const history=await connect(key)
 let data=[]
 if(mode==='save'||mode==='verify'||mode==='inspect'){
  data=JSON.parse(Buffer.from(input.archive,'base64')).records
  if(!Array.isArray(data)||!data.length)refuse()
 }
 if(mode==='capture'||mode==='inspect'){
  if(!input.service||input.service.length<40)refuse()
  const get=async path=>{
   const r=await fetch(host+path,{headers:{Authorization:'Bearer '+input.service},
    signal:AbortSignal.timeout(15000),redirect:'error'})
   if(!r.ok)refuse()
   return r.json()
  }
  const list=await get('/runs')
  if(mode==='inspect'){
   process.stdout.write(JSON.stringify(await inspectCoverage(history,data,list)))
   return
  }
  for(const row of list){
   if(['queued','running','interrupted'].includes(row.state))continue
   if(!/^[0-9a-f]{32}$/.test(row.id))refuse()
   const detail=await get('/runs/'+row.id)
   const events=await get('/runs/'+row.id+'/history')
   data.push({row,detail,history:events})
  }
 }
 let created=0
 if(mode==='save'||mode==='capture'){
  for(const record of data)if((await history.publish(record)).created)created++
 }
 const stored=await history.restore()
 const index=new Set(stored.map(r=>JSON.stringify(r)))
 if(data.some(r=>!index.has(JSON.stringify(r))))refuse()
 const result={created,verified:stored.length,matched:data.length,events:stored.reduce((n,r)=>n+r.history.length,0)}
 if(mode==='index'||mode==='check-index'){
  result.indexed=0
  for(const record of stored){
   if(mode==='index')await history.publish(record)
   const copy=await history.find(record.row.id,record.row.state)
   if(JSON.stringify(copy)!==JSON.stringify(record))refuse()
   result.indexed++
  }
 }
 if(mode==='restore')result.records=stored
 process.stdout.write(JSON.stringify(result))
}
if(import.meta.main)main(process.argv[2]).catch(()=>{
 console.error('Cloud history operation refused. No automatic retry.')
 process.exitCode=1
})
