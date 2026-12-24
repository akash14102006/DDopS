import {spawnSync} from 'node:child_process'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {createServer} from 'node:net'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
if(+process.versions.node.split('.')[0]<24)throw Error('Install Node.js 24 or newer.')
if(process.platform!=='win32')throw Error('The bundled local services target Windows x64. Use Windows with Python 3.12 and JDK 21.')
function run(bin,...args){
 const r=spawnSync(bin,args,{stdio:'inherit',windowsHide:true})
 if(r.error)throw r.error
 if(r.status!==0)throw Error(bin+' failed. Check dependencies above.')
}
function npm(...args){run(process.execPath,process.env.npm_execpath,...args)}
function digest(file){return createHash('sha256').update(readFileSync(file)).digest('hex')}
const installOnly=process.argv.includes('--install')
if(!installOnly){
 const ports=[Number(process.env.PORT||8787),Number(process.env.DDOPS_AGENT_PORT||8791),Number(process.env.DDOPS_METRICS_PORT||19090)]
 if(new Set(ports).size!==3||ports.some(p=>!Number.isInteger(p)||p<1024||p>65535))throw Error('Choose three distinct unprivileged local ports.')
 process.env.DDOPS_METRICS_PORT=String(ports[2])
 for(const port of ports){
  await new Promise((ok,fail)=>{
   const s=createServer()
   s.once('error',()=>fail(Error('Port '+port+' is in use. Stop the other DDopS instance first.')))
   s.listen(port,'127.0.0.1',()=>s.close(ok))
  })
 }
}
for(const folder of ['.','observer','agents/observer','graph']){
 const hash=digest(folder+'/package-lock.json'),marker=folder+'/node_modules/.ddops-lock'
 if(!existsSync(marker)||readFileSync(marker,'utf8')!==hash){
  npm('ci','--prefix',folder,'--include=dev','--ignore-scripts','--prefer-offline','--no-audit','--no-fund')
  writeFileSync(marker,hash)
 }
}
const py='agents/.venv/Scripts/python.exe'
if(!existsSync(py))run('py','-3.12','-m','venv','agents/.venv')
const req='agents/requirements.txt',stamp='agents/.venv/installed',wheel='llama-cpp-python==0.3.19'
if(!existsSync(stamp)||readFileSync(stamp,'utf8')!==digest(req)+wheel){
 run(py,'-m','pip','install','--disable-pip-version-check','-r',req)
 run(py,'-m','pip','install','--disable-pip-version-check','--only-binary',':all:','--extra-index-url','https://abetlen.github.io/llama-cpp-python/whl/cpu',wheel)
 writeFileSync(stamp,digest(req)+wheel)
}
run(py,'scripts/assets.py')
npm('run','build','--prefix','graph')
npm('run','build')
if(!installOnly){
 process.env.DDOPS_JURY='1'
 process.env.FEDEX_ENABLED='false'
 process.env.HOST='127.0.0.1'
 console.log('Open http://127.0.0.1:'+(process.env.PORT||8787)+' and sign in with the jury credentials.')
 await import('./scripts/server.mjs')
}
