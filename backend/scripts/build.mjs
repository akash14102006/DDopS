import {mkdir,readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {build} from 'esbuild'
const src=file=>readFile('../frontend/'+file,'utf8')
for(const folder of ['dist/server'])await mkdir(folder,{recursive:true})
const client=(await build({stdin:{contents:await src('login.js')+'\n'+await src('workbench.js')+'\n'+await src('app.js')+'\n'+await src('action.js')+'\n'+await src('observatory.js')+'\n'+await src('workspace/personal.js'),resolveDir:process.cwd()+'/../frontend'},nodePaths:[process.cwd()+'/node_modules'],bundle:true,write:false,minify:true,platform:'browser',target:'es2022'})).outputFiles[0].text
const font=await readFile('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2','base64')
const css="@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,"+font+") format('woff2')}\n"+await readFile('node_modules/leaflet/dist/leaflet.css','utf8')+'\n'+await src('style.css')+'\n'+await src('action.css')+'\n'+await src('observatory.css')+'\n'+await src('settings/settings.css')+'\n'+await src('workspace/shell.css')
const contract=JSON.parse(await readFile('contracts/fedex.json','utf8'))
if(contract.endpoint!=='https://apis.fedex.com/track/v1/trackingnumbers')throw Error('Unexpected carrier endpoint')
// Keep the app's single-file deployment. Only the reviewed illustration files are public.
const art={}
for(const name of ['case-search','street-map','report-saved','sign-in','verified','importing','saved','investigate','code-review','thinking','tracking','connections','handoff','courier']){
 const image=['handoff','courier'].includes(name)
 const path='/ddops-motion/assets/'+name+(image?'.webp':'.json')
 const raw=await readFile('../frontend/public'+path)
 art[path]=image?raw.toString('base64'):JSON.stringify(JSON.parse(raw))
}
const code=['const art='+JSON.stringify(art)+';','const contract='+JSON.stringify(contract)+';',`import {StateGraph,Annotation,START,END} from '@langchain/langgraph/web';`,
 ...await Promise.all(['engine.js','agents.js','fedex.js','telemetry.js','ops.js','api.js'].map(file=>readFile('src/'+file,'utf8'))),
 'const page='+JSON.stringify(await src('index.html'))+';',
 'const css='+JSON.stringify(css)+';',
 'const client='+JSON.stringify(client)+';',
 'export {fedView,serve,validate,investigate,rules,conforms,contract,fedexRules,classify,fedexConfig,retryAfter,fedTime};',
 'export default {fetch(request,env){return serve(request,env,null)}}'
].join('\n')
await build({stdin:{contents:code,resolveDir:process.cwd()},bundle:true,platform:'browser',format:'esm',target:'es2022',minify:true,define:{DDOPS_WEB_BUILD:JSON.stringify(createHash('sha256').update(client).digest('hex')),'process.env.NODE_ENV':'"production"'},outfile:'dist/server/index.js'})
