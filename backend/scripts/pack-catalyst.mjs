// Builds a clean directory for Catalyst's standalone AppSail uploader.
// Run in backend after building the web client and graph. Never upload the parent folder.
import {build} from 'esbuild'
import {readFileSync,writeFileSync,mkdirSync,copyFileSync,readdirSync,mkdtempSync,existsSync,statSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {randomBytes,scryptSync} from 'node:crypto'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const base=resolve('data/catalyst')
mkdirSync(base,{recursive:true,mode:0o700})
const out=mkdtempSync(base+'/bundle-')
const origin=process.argv[2]||'https://unconfigured.development.catalystappsail.in'
if(new URL(origin).origin!==origin||!origin.startsWith('https://'))throw Error('Expected the exact HTTPS service origin')
function copy(file){
 mkdirSync(dirname(out+'/'+file),{recursive:true})
 copyFileSync(file,out+'/'+file)
}
for(const f of ['dist/server/index.js','agents/client.cjs','graph/model.cjs','graph/inputs.cjs',
 'graph/public/app.js','graph/public/index.html','graph/public/style.css','src/api.js','src/ops.js','src/fedex.js'])copy(f)
for(const f of readdirSync('drizzle').filter(x=>x.endsWith('.sql')))copy('drizzle/'+f)
for(const f of ['action-system','bridge','diagnosis','extensions','intake','investigator','jury','live-logs','llm','observer','server','signals','sqlite'])copy('scripts/'+f+'.mjs')
copy('scripts/preload.cjs')
for(const f of ['instrument','store','operations','website','connector','mcp','evidence'])copy('observer/'+f+'.cjs')
// Bundle JS dependencies, preserving the filesystem layout for migrations, MCP and source references.
for(const [dep,root] of [['@langchain/langgraph','.'],['@babel/parser','.'],...Object.keys(JSON.parse(readFileSync('observer/package.json')).dependencies).filter(d=>d!=='@modelcontextprotocol/sdk').map(d=>[d,'observer'])]){
 const dir=resolve(out,root,'node_modules',dep)
 await build({stdin:{contents:'module.exports=require('+JSON.stringify(dep)+')',resolveDir:resolve(root)},bundle:true,platform:'node',target:'node24',format:'cjs',outfile:dir+'/index.js',minify:true,logLevel:'error'})
 const names=dep==='@babel/parser'?'parse':dep==='@langchain/langgraph'?'Annotation,StateGraph,START,END':null
 if(names)writeFileSync(dir+'/public.mjs','import mod from "./index.js"; export const {'+names+'}=mod;')
 writeFileSync(dir+'/package.json',JSON.stringify({name:dep,type:'commonjs',main:names?'public.mjs':'index.js'}))
}
for(const f of ['connector','mcp']){
 await build({entryPoints:['observer/'+f+'.cjs'],bundle:true,platform:'node',target:'node24',format:'cjs',outfile:out+'/observer/'+f+'.cjs',external:['./store.cjs','./mcp.cjs'],minify:true,logLevel:'error'})
}
writeFileSync(out+'/observer/package.json','{"type":"commonjs"}')
writeFileSync(out+'/package.json','{"private":true,"type":"module","scripts":{"start":"node cloud.mjs"}}')
writeFileSync(out+'/cloud.mjs',`const port=process.env.X_ZOHO_CATALYST_LISTEN_PORT
if(!port)throw Error('AppSail port required')
Object.assign(process.env,{NODE_ENV:'production',HOST:'0.0.0.0',PORT:port,ORIGIN:${JSON.stringify(origin)},FEDEX_ENABLED:'false',DDOPS_CATALYST:'1',DDOPS_PROMETHEUS:'off',DDOPS_GRAPH:'off'})
await import('./scripts/server.mjs')
`)
// Only the dedicated AppSail service credential belongs in this server bundle.
const serviceKey=readFileSync(base+'/worker/state/backend.key','utf8').trim()
if(!/^[A-Za-z0-9_-]{54}$/.test(serviceKey))throw Error('Missing worker credential')
mkdirSync(out+'/agents/.runtime',{mode:0o700})
writeFileSync(out+'/agents/.runtime/backend.key',serviceKey,{mode:0o600})
if(existsSync(base+'/gateway.key'))copyFileSync(base+'/gateway.key',out+'/agents/.runtime/gateway.key')
const passFile=base+'/jury.txt'
if(!existsSync(passFile))writeFileSync(passFile,randomBytes(24).toString('base64url')+'\n',{mode:0o600,flag:'wx'})
const secret=readFileSync(passFile,'utf8').trim()
if(secret.length<28)throw Error('Invalid cloud credential')
const salt=randomBytes(24).toString('hex')
const hash=scryptSync(secret,salt,64,{N:16384,r:8,p:8,maxmem:256*1024*1024}).toString('hex')
// Preserve an existing invitation and its original expiry on routine updates.
const existing=base+'/jury-invite.txt'
const previous=existsSync(existing)?readFileSync(existing,'utf8').trim():''
const priorExpiry=previous?Math.floor(statSync(existing).mtimeMs)+30*86400000:0
const reuse=process.argv.includes('--keep-invite')&&previous.startsWith(origin+'/#jury=')&&/^[\w-]{43}$/.test(previous.slice(origin.length+7))&&priorExpiry>Date.now()
const ticket=reuse?previous.slice(origin.length+7):randomBytes(32).toString('base64url')

const invite=scryptSync(ticket,salt,64,{N:16384,r:8,p:8,maxmem:256*1024*1024}).toString('hex')
const until=reuse?priorExpiry:Date.now()+30*86400000
writeFileSync(out+'/cloud-verifier.json',JSON.stringify({salt,hash,invite,until,publicJury:true}))
writeFileSync(base+'/invite-'+out.split(/[\\/]/).pop()+'.txt',origin+'/#jury='+ticket+'\n',{mode:0o600})
writeFileSync(out+'/scripts/jury-verifier.json','{}')
console.log(out)
