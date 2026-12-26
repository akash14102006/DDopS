import {parse} from '@babel/parser'
import {createHash} from 'node:crypto'
import {posix} from 'node:path'
const fail=message=>{throw Object.assign(Error(message),{status:422})}
const types=/\.(ts|tsx|js|jsx|mjs|cjs|py|java|cs|go|rb|php|rs|json|ndjson|jsonl|txt|log|csv|md|sql|yaml|yml|xml|html|css|scss|vue|properties)$/i
const patterns=[
 ['database_connection',/(?:SQLSTATE.?(?:08|57P)|(?:sqlite|database|postgres|mysql|mongodb|jdbc).{0,70}(?:connection refused|unavailable|cannot connect|connection failed|timed out)|ECONNREFUSED.{0,30}(?:5432|3306|27017))/i],
 ['database_lock',/SQLITE_BUSY|SQLITE_LOCKED|database is locked|deadlock detected/i],
 ['database_schema',/no such (?:column|table)|relation .{0,100} does not exist|unknown column/i],
 ['database_constraint',/SQLITE_CONSTRAINT|duplicate key value|foreign key constraint failed/i],
 ['service_timeout',/timed? out|ETIMEDOUT|deadline exceeded|gateway timeout/i],
 ['server_error',/(?:HTTP\/[12](?:\.\d)?[" ]+|status(?:_code|Code)?["':= ]+|^)(?:5\d\d)\b/i],
 ['access_denied',/(?:HTTP\/[12](?:\.\d)?[" ]+|status(?:_code|Code)?["':= ]+|^)(?:401|403)\b/i],
 ['application_error',/\b(?:ERROR|FATAL|TypeError|ReferenceError|Traceback|Exception)\b/i]
]
export async function inspect(files){
 if(!Array.isArray(files)||!files.length||files.length>300)fail('Select 1 to 300 supported files.')
 const paths=new Map(),rows=[],examples=[],edges=[],counts={},kinds={},stages=new Map()
 let bytes=0,lines=0,angular=0,configs=0,dependencies=0
 for(const [i,f] of files.entries()){
  if(typeof f?.path!=='string'||f.path.length>300||typeof f.text!=='string'||f.text.includes('\0')||!types.test(f.path)||/(?:^|\/)(?:\.|node_modules\/|dist\/|build\/|coverage\/|target\/)|\\|:|(?:credential|private[-_]?key|secrets?\.|passwords?\.)/i.test(f.path))fail('Exclude private, binary, generated and unsupported files.')
  if(paths.has(f.path))fail('Two files have the same path. Select their parent folder instead.')
  bytes+=Buffer.byteLength(f.text)
  if(bytes>3500000||f.text.length>750000)fail('Limit the selection to 3.5 MB and each file to 750 KB.')
  paths.set(f.path,i+1)
 }
 function note(rule,n,line){
  counts[rule]=(counts[rule]||0)+1
  if(counts[rule]<=3)examples.push({rule,n,line})
 }
 for(const [i,{path,text}] of files.entries()){
  const n=i+1,ext=path.match(types)[1].toLowerCase(),source=/^(?:ts|tsx|js|jsx|mjs|cjs|py|java|cs|go|rb|php|rs|vue|sql)$/.test(ext)
  const config=/(^|\/)(angular|package|tsconfig[^/]*|appsettings[^/]*)\.json$|\.(properties|ya?ml)$/i.test(path)
  const kind=config?'configuration':source?'source':/^(txt|csv|log|ndjson|jsonl|json)$/.test(ext)?'records':'document'
  kinds[kind]=(kinds[kind]||0)+1
  if(config)configs++
  if(/angular\.json$/.test(path)||/@angular\/core/.test(text))angular++
  if(/^(?:ts|tsx|jsx|js|mjs|cjs)$/.test(ext)){
   const plugins=['decorators-legacy']
   if(/^tsx?$/.test(ext))plugins.push('typescript')
   if(/^(tsx|jsx|js)$/.test(ext))plugins.push('jsx')
   try{parse(text,{sourceType:'unambiguous',plugins})}
   catch(err){if(!err.loc)fail('Source parser unavailable.');note('syntax',n,err.loc.line||1)}
   for(const m of text.matchAll(/(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)['"](\.{1,2}\/[^'"\n]+)['"]/g)){
    dependencies++
    const root=posix.normalize(posix.join(posix.dirname(path),m[1]))
    const to=['','.ts','.tsx','.js','.jsx','.json','/index.ts','/index.js'].map(s=>paths.get(root+s)).find(Boolean)
    if(to&&edges.length<30)edges.push([n,to])
   }
   const swallowed=/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/.exec(text)
   if(swallowed)note('empty_handler',n,text.slice(0,swallowed.index).split('\n').length)
  }
  let parsed
  if(ext==='json'&&!/tsconfig/i.test(path)){
   try{parsed=JSON.parse(text)}catch{note('invalid_json',n,1)}
  }
  function compare(x,line){
   if(!x||typeof x!=='object')return
   const key=x.parcel_id??x.shipment_id??x.tracking_id
   if(!key)return
   const stamp=Date.parse(x.observed_at||x.timestamp)
   const stage=String(x.stage??x.status??'').toLowerCase()
   const display=String(x.display_status??x.customer_status??'').toLowerCase()
   if(stage==='delivered'&&display&&display!=='delivered')note('display_mismatch',n,line)
   if(!Number.isFinite(stamp)||stamp>Date.now())return
   const old=stages.get(key)
   if(!old||old.stamp<stamp)stages.set(key,{stage,stamp,due:Date.parse(x.next_update_due),n,line})
  }
  if(kind==='records'&&parsed)(Array.isArray(parsed)?parsed:[parsed]).forEach((x,k)=>compare(x,k+1))
  for(const [k,row] of text.split('\n').entries()){
   lines++
   if(kind!=='records')continue
   const rule=patterns.find(([,p])=>p.test(row))
   if(rule)note(rule[0],n,k+1)
   if(/^(?:ndjson|jsonl)$/.test(ext)&&row.trim())try{compare(JSON.parse(row),k+1)}catch{note('invalid_json',n,k+1)}
  }
  rows.push({n,kind})
 }
 for(const {stage,due,n,line} of stages.values())if(['accepted','in_transit','out_for_delivery'].includes(stage)&&due<Date.now())note('missed_update',n,line)
 const selected=examples.length?examples:[{rule:'inventory',n:1,line:1}]
 const observed_at=new Date().toISOString()
 return {summary:{files:files.length,bytes,lines,kinds,configs,angular,dependencies,edges,counts,examples},records:selected.map(({rule,n,line})=>({
  signal:'file',id:createHash('sha256').update(files[n-1].text).update([n,line,rule].join('/')).digest('hex'),
  service:'local-review',observed_at,file_number:n,file_line:line,file_kind:rows[n-1].kind,rule
 }))}
}
