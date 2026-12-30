import {answer as personalAnswer,activity as renderSteps,voice,streamAsk} from './workspace/response.js'
let stopVoice,selectedSignal
// Compiled with app.js and action.js. Keep the shared data plane out of personal sessions.
import {paths as personalPaths} from './workspace/routes.mjs'
import {watchSignals,streetView} from './workspace/live.js'
let disposePanel,personalRows=[]
const privatePages=[2,5,6,7,9,11,12,13,14,15,16,17,19,20]
let privateVersion=0,privateCache,privateLoad,privateContext,lastAnswer=''
function privatePath(path){
 const slug=path.replace(/^\/|\/$/g,'')
 if(!slug)return 20
 if(slug==='run-history')return 13
 if(slug==='plugins')return 6
 if(/^settings(\/|$)|^access$/.test(slug))return 8
 const index=personalPaths.indexOf(slug)
 return privatePages.includes(index)?index:-1
}
async function privateData(){
 if(privateCache&&Date.now()-privateCache.at<30000)return privateCache.data
 if(!privateLoad){
  const load=accountAPI('personal-history',{includeUsage:true,expectedAccount:privateContext.profile.accountId}).then(data=>{
   if(privateLoad===load)privateCache={at:Date.now(),data}
   return data
  }).finally(()=>{if(privateLoad===load)privateLoad=null})
  privateLoad=load
 }
 return privateLoad
}
function privateChrome(){
 if(!$('#rail .tray'))actionShell()
 const rail=$('#rail')
 for(const button of rail.querySelectorAll('[data-a]')){
  const key=button.dataset.a
  const chosen=location.pathname==='/run-history'?key==='history':key==='nav:'+view&&view!==6||key==='kind:'+skillType&&view===6||key==='expandAgents'&&view===5
  button.classList.toggle('chosen',chosen)
  if(chosen&&view!==8)button.setAttribute('aria-current','page')
  else button.removeAttribute('aria-current')
 }
 const bar=$('#bar')
 const heading=location.pathname==='/run-history'?'Run history':nav[view][0]
 bar.querySelector('.ws-user')?.removeAttribute('open')
 bar.querySelector('.barName').innerHTML='<a class="ws-crumb" href="/dashboard">DDopS</a><span class="ws-crumb">/</span>'+icon(view===5?'MessageSquare':nav[view][1],21)+esc(heading)
 bar.querySelectorAll('[data-a="history"],[data-a="usage"],[data-a="refresh"],[data-a="nav:5"]').forEach(el=>el.remove())
 bar.querySelector('.spacer').insertAdjacentHTML('afterend',view===5?btn('history','History','History')+btn('usage','Usage','Layers'):ib('refresh','RefreshCw','Refresh data')+btn('nav:5','Ask an agent','MessageSquare','primary'))
 document.body.classList.remove('open')
 document.body.classList.toggle('chat',view===5)
 document.title=heading+' · DDopS AI'
}
function openPersonal(ctx){
 privateContext=ctx
 document.addEventListener('visibilitychange',async()=>{
  if(document.hidden)return
  try{
   const profile=await accountAPI('me')
   if(profile.accountId!==ctx.profile.accountId||!profile.personalWorkspace||!profile.terms)leave()
  }catch(e){if(e.status===401||e.status===403)leave()}
 })
 window.addEventListener('message',e=>{
  const frame=$('.signalViewport iframe')
  if(view===11&&e.origin===location.origin&&frame&&e.source===frame.contentWindow&&e.data==='private-graph-ready')e.source.postMessage({type:'private-history',reports:personalRows.map(({id,model,tokens,created,evidence})=>({id,model,tokens,created,evidence:JSON.stringify(evidence)}))},location.origin)
 })
 document.body.classList.remove('juryGate')
 document.body.classList.add('actionApp')
 if(localStorage.getItem('ddops-fold')==='1')document.body.classList.add('narrow')
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 window.addEventListener('pagehide',()=>{disposePanel?.();$('#main').replaceChildren();$('#rail').replaceChildren();privateCache=null},{once:true})
 window.addEventListener('popstate',()=>personalNavigate())
 document.addEventListener('click',e=>{
  if(e.defaultPrevented||e.button||e.ctrlKey||e.shiftKey||e.metaKey||e.altKey)return
  const link=e.target.closest('a[href]')
  if(!link||link.target||link.hasAttribute('download')||link.origin!==location.origin||link.hash||privatePath(link.pathname)<0)return
  e.preventDefault()
  personalNavigate(link.pathname+link.search)
 })
 return personalNavigate()
}
async function personalNavigate(path,force=false){
 if(path&&location.pathname+location.search!==path)history.pushState(null,'',path)
 disposePanel?.();disposePanel=null
 const version=++privateVersion
 if(force){privateCache=null;privateLoad=null}
 view=privatePath(location.pathname)
 if(view<0||location.pathname==='/'){view=20;history.replaceState(null,'','/dashboard')}
 skillType=location.pathname==='/plugins'?'plugin':'skill'
 const agent=new URLSearchParams(location.search).get('agent')
 if(Object.hasOwn(rolesUI,agent))focusAgent=agent
 const main=$('#main')
 privateChrome()
 main.scrollTop=0
 main.classList.toggle('private-settings',view===8)
 main.setAttribute('aria-busy','true')
 const timer=setTimeout(()=>{if(version===privateVersion)main.innerHTML='<div class="private-skeleton" role="status" aria-label="Loading content"><div></div><div></div><div></div></div>'},130)
 try{
  if(view===8){
   const profile=await accountAPI('me')
   if(version!==privateVersion)return
   if(profile.accountId!==privateContext.profile.accountId||!profile.personalWorkspace||!profile.terms)return leave()
   const root=document.createElement('div')
   root.className='settingsView'
   main.replaceChildren(root)
   return await settings({...privateContext,profile,root})
  }
  const h=await privateData()
  if(version!==privateVersion)return
  renderPersonal(h)
 }catch(e){
  if(version===privateVersion)main.innerHTML=blank('Unable to load this screen',e.message,'Activity',btn('refresh','Retry','RefreshCw'))
 }finally{
  clearTimeout(timer)
  if(version===privateVersion){
   main.removeAttribute('aria-busy')
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches)main.firstElementChild?.animate([{opacity:.75,transform:'translateY(3px)'},{opacity:1,transform:'none'}],{duration:140})
  }
 }
}
function renderPersonal(h){
 const u=h.usage
 personalRows=h.reports.map(r=>({...r,created:Number(r.created),evidence:JSON.parse(r.evidence),state:'complete',kind:'manual',title:'Investigation · '+shortTime(Number(r.created))}))
 desk={...desk,runs:personalRows,runsAvailable:true,sources:{personal:true,ready:u.ready,usage:u},casesAvailable:false}
 const main=$('#main')
 const page=content=>'<section class="ws-page"><h1>'+esc(nav[view][0])+'</h1>'+content+'</section>'
 const empty=blank('No personal investigations yet.','Start with a redacted log, trace or code excerpt.','FolderOpen',btn('nav:5','Open agent','MessageSquare','primary'))
 if(view===5){
  main.innerHTML=actionPage()
  $('#workerStatus').textContent='Groq is unavailable. Check Connections.'
  $('.reviewPrivacy').textContent='Only attach authorized, redacted text. Groq receives the question, skill, excerpts and selected private MCP results.'
  $('#actionForm').insertAdjacentHTML('beforebegin','<div id="private-result" aria-live="polite"></div>')
  const form=$('#actionForm')
  form.querySelector('.send').insertAdjacentHTML('beforebegin','<button type="button" id="dictate" aria-label="Dictate question">'+icon('Mic',19)+'</button>')
  form.insertAdjacentHTML('afterbegin','<small role="status" id="voice-status"></small>')
  stopVoice=voice($('#dictate'),$('#query'),$('#voice-status'))
  const disconnect=watchSignals($('#chat-signals'),()=>accountAPI('personal-signals',{expectedAccount:privateContext.profile.accountId}),esc)
  disposePanel=()=>{stopVoice();disconnect()}
  if(selectedSignal)$('#query').placeholder='Ask about trace '+selectedSignal.slice(0,10)
  $('#private-result').innerHTML=requesting?'Investigation in progress…':lastAnswer
  return
 }
 if(view===2||view===9){
  main.innerHTML=page('<div id="live-panel"></div>')
  const panel=$('#live-panel')
  disposePanel=view===2?streetView(panel,L):watchSignals(panel,()=>accountAPI('personal-signals',{expectedAccount:privateContext.profile.accountId}),esc)
  return
 }
 if(location.pathname==='/run-history'){
  main.innerHTML='<section class="ws-page"><h1>Run history</h1>'+(personalRows.map(r=>'<details class="ws-list"><summary>'+esc(r.title)+' · '+esc(r.model)+'</summary>'+renderSteps(r.evidence,true)+'<a class="ws-link" href="/reports?run='+r.id+'">Open report</a></details>').join('')||empty)+'</section>'
  return
 }
 if(view===11){main.innerHTML='<section class="signalViewport"><iframe src="/personal-graph/" title="Interactive 3D knowledge graph" allow="fullscreen"></iframe></section>';return}
 if([13,14,17].includes(view)){
  const id=new URLSearchParams(location.search).get('run')
  const rows=id?personalRows.filter(r=>r.id===id):personalRows
  main.innerHTML=page(rows.map(r=>'<details class="ws-list" '+(id?'open':'')+'><summary>'+esc(r.title)+' · '+esc(r.model)+'</summary>'+personalAnswer(r)+btn('personalExport:'+r.id,'Download report','Download')+'</details>').join('')||(id?'Report unavailable.':empty))
  return
 }
 if(view===12){
  main.innerHTML=personalUsagePanel(u)
  const screenSize=matchMedia('(min-width:711px)')
  screenSize.addEventListener('change',paintPersonalCharts)
  disposePanel=()=>screenSize.removeEventListener('change',paintPersonalCharts)
  paintPersonalCharts()
  return
 }

 if(view===7||view===6){
  main.innerHTML=page('<article class="ws-list">'+(view===7?'Groq · '+(u.ready?'Configured':'Unavailable')+'<p>FedEx disabled. Shared MCP telemetry requires separate authorization.</p>':skillType==='skill'?'Attach a Markdown skill in the agent composer.':'Use Plugins in the composer to query your own investigation logs, traces and metrics.')+btn('nav:5','Open agent','MessageSquare')+'</article>')
  return
 }
 main.innerHTML=workspacePage(view,{desk,me,roles:rolesUI,phase:formatPhase,nav,icon,actions:btn})
 if(view===20){
  main.querySelector('.ws-page').insertAdjacentHTML('beforeend','<section class="ws-list" id="dashboard-signals"></section><section id="dashboard-map"></section>')
  const cancel=watchSignals($('#dashboard-signals'),()=>accountAPI('personal-signals',{expectedAccount:privateContext.profile.accountId}),esc)
  const stop=streetView($('#dashboard-map'),L)
  disposePanel=()=>{cancel();stop()}
 }
}
function personalLog(){
 return '<section class="logArea"><label><input type="checkbox" id="with-live" checked> Include private request telemetry in Groq analysis</label><label><input type="checkbox" id="with-account"> Include my five latest account events</label><div id="chat-signals"></div></section>'
}
async function personalSubmit(question){
 let target=$('#private-result'),send=$('#actionForm .send')
 if(!question.trim()&&!selectedFiles.length)return $('#query').focus()

 stopVoice?.();requesting=true;send.disabled=true
 const steps=[]
 target.innerHTML=scene('case-search')+' Submitting investigation…';target.scrollIntoView({block:'start'})
 try{
  const account=$('#with-account').checked
  const evidence=(await Promise.all(selectedFiles.map(file=>file.text()))).join('\n')
  const live=$('#with-live').checked
  const r=await streamAsk({live,selectedTrace:live?selectedSignal:undefined,expectedAccount:privateContext.profile.accountId,question:question.trim()||'Investigate this excerpt',agent:focusAgent,evidence,skill:reviewSkill?.text,tools:reviewPlugin?.tools,account},event=>{
   if(event.action==='mcp_recent_logs'||event.action==='groq')steps.splice(0,steps.length,...steps.filter(e=>e.result!=='running'))
   steps.push(event)
   if(view===5&&$('#private-result'))$('#private-result').innerHTML=scene('case-search')+renderSteps(steps,true)
  })
  selectedSignal=null
  privateCache=null;privateLoad=null
  lastAnswer=personalAnswer(r,true)+scene('report-saved')+'<a class="ws-link" href="/reports?run='+r.id+'">Open report</a>'
  draft='';clearReview()
  if(view!==5){if([11,12,13,14,17,20].includes(view))await personalNavigate();return}
  target=$('#private-result');if(!target)return
  target.innerHTML=lastAnswer;$('#query').value='';updateReview()
  target.scrollIntoView({block:'start'})
 }catch(e){lastAnswer=esc(e.message);if(view===5&&$('#private-result'))$('#private-result').textContent=e.message}
 finally{requesting=false;send.disabled=false;if(view===5&&$('#actionForm .send'))$('#actionForm .send').disabled=!desk.sources.ready}
}
function personalClick(key,v){
 if(key==='signalReview'){
  if(requesting)return
  selectedSignal=v
  draft='Explain this request, identify any failure and give a safe validation step.'
  return personalNavigate('/chat')
 }
 if(key==='privateTheme'){
  const mode=surfaceTheme()==='light'?'dark':'light'
  localStorage.setItem('ddops-surface',mode)
  $('#llmDesk').dataset.mode=mode
  return paintPersonalCharts()
 }
 if(key==='llm'&&v.startsWith('legend:')){
  const [,i,j]=v.split(':')
  const plot=lm.charts[i],name=plot.title+plot.lines[j].name
  if(lm.hidden.has(name))lm.hidden.delete(name)
  else lm.hidden.add(name)
  return paintPersonalCharts()
 }
 const go=i=>personalNavigate(urlFor(i,skillType))
 if(key==='nav')return +v===8?personalNavigate('/settings/profile'):privatePages.includes(+v)&&go(+v)
 if(key==='account')return personalNavigate('/settings/profile')
 if(key==='expandAgents'){const toggle=$('[data-a=expandAgents]');menuOpen=!menuOpen;toggle.setAttribute('aria-expanded',String(menuOpen));$('.branches').hidden=!menuOpen;return}
 if(key==='fresh'){if(requesting)return notify('Investigation in progress.');draft='';selectedSignal=null;clearReview();lastAnswer='';focusAgent='auto';return go(5)}
 if(key==='history')return personalNavigate('/run-history')
 if(key==='usage')return go(12)
 if(key==='refresh')return personalNavigate(null,true)
 if(key==='kind'){skillType=v;return go(6)}
 if(key==='focus'){focusAgent=v;$('#focusAgent').value=v;$('#query').focus();return}

 if(key==='personalExport'){
  const r=personalRows.find(x=>x.id===v)
  if(r)download('investigation-'+r.id+'.json',JSON.stringify(r,null,2),'application/json')
  return
 }
 if(['fold','expandAgents','attach','unfile','pickSkill','useSkill','usePlugin','pickPlugin','pickFolder','pickFiles'].includes(key))return actionClick(key,v)
}

function paintPersonalCharts(){
 const end=Math.floor(Date.now()/1000),start=end-3600,groups=new Map()
 for(const r of usageReports(Date.now())){
  const g=r.evidence.find(e=>e.action==='groq')
  if(!g||!Number.isFinite(g.at)||g.at<start*1000)continue
  const label=Math.floor(g.at/60000)*60
  if(!groups.has(label))groups.set(label,[])
  groups.get(label).push({...g,total:r.tokens})
 }
 const series=Array.from(groups,([label,rows])=>{
  const sum=k=>rows.every(r=>r[k]!=null)?rows.reduce((n,r)=>n+r[k],0):null
  return {label,n:rows.length,prompt:sum('input'),completion:sum('output'),total:sum('total'),peak:Math.max(...rows.map(r=>r.ms))}
 })
 lm.data={start,end,bins:60,series}
 lm.charts=[]
 const area=$('#privatePlots')
 area.innerHTML=lmChart('Completed requests','Calls / min',[['Groq','n']],null,true)+lmChart('Tokens','Tokens / min',[['Input','prompt'],['Output','completion'],['Total','total']])+lmChart('Peak latency','ms',[['Groq','peak']])
 area.onpointermove=lmHover
 area.onpointerleave=()=>$('#lmTip')?.remove()
}
function usageReports(now){
 return personalRows.filter(r=>r.created>=now-3600000&&r.created<=now).sort((a,b)=>b.created-a.created).slice(0,50)
}
function personalUsagePanel(u){
 const format=n=>n==null?'N/A':Number(n).toLocaleString('en-US')
 const meter=(label,n,max)=>'<label>'+label+'<b>'+format(n)+' / '+format(max)+'</b><progress aria-label="'+label+'" max="'+Number(max)+'" value="'+Number(n)+'"></progress></label>'
 const cards=u.windows.map(w=>'<div class="quota"><strong>'+esc(w.label)+'</strong>'+meter('Requests',w.count,w.requests)+meter('Tokens',w.used,w.tokens)+'</div>').join('')
 const rows=usageReports(Date.now())
 const history=rows.map(r=>{
  const g=r.evidence.find(e=>e.action==='groq')
  return '<a class="usageRow" href="/reports?run='+encodeURIComponent(r.id)+'"><strong>'+esc(shortTime(r.created))+'</strong><span>'+esc(r.model)+'</span><span>'+format(r.tokens)+' tokens</span><span>'+format(g?.ms)+' ms</span><b>'+(g?'HTTP '+esc(g.result):'N/A')+'</b></a>'
 }).join('')
 return '<section id="llmDesk" class="personalUsage" data-mode="'+surfaceTheme()+'"><div class="lmTop"><h2>Usage limits</h2>'+btn('privateTheme','Switch theme','Settings')+'</div><p>Used / limit · Requests in progress reserve tokens until usage is confirmed.</p><div class="quotaGrid">'+cards+'</div><h2>Last hour</h2><p>Showing '+rows.length+' of up to 50 recent saved reports. Charts use recorded Groq calls.</p><div id="privatePlots" class="lmGrid"></div><h2>Saved reports</h2><div class="usageList">'+(history||'<p>No reports saved in the last hour.</p>')+'</div></section>'
}
