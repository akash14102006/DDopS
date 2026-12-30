// Compiled with app.js and action.js. Keep the shared data plane out of personal sessions.
import {paths as personalPaths} from './workspace/routes.mjs'
let personalRows=[]
const privatePages=[5,6,7,9,11,12,13,14,15,16,17,19,20]
async function openPersonal(){
 document.body.classList.remove('juryGate')
 document.body.classList.add('actionApp')
 if(localStorage.getItem('ddops-fold')==='1')document.body.classList.add('narrow')
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 window.addEventListener('pagehide',()=>{$('#main').replaceChildren();$('#rail').replaceChildren()},{once:true})
 const path=location.pathname.slice(1).replace(/\/$/,'')
 skillType=path==='plugins'?'plugin':'skill'
 view=path==='plugins'?6:personalPaths.indexOf(path)
 if(!privatePages.includes(view)){view=20;history.replaceState(null,'','/dashboard')}
 const agent=new URLSearchParams(location.search).get('agent')
 if(Object.hasOwn(rolesUI,agent))focusAgent=agent
 const [u,h]=await Promise.all([accountAPI('personal-usage',{}),accountAPI('personal-history',{})])
 personalRows=h.reports.map(r=>({...r,created:Number(r.created),evidence:JSON.parse(r.evidence),state:'complete',kind:'manual',title:'Investigation · '+shortTime(Number(r.created))}))
 desk={...desk,runs:personalRows,runsAvailable:true,sources:{personal:true,ready:u.ready,usage:u},casesAvailable:false}
 document.body.classList.toggle('chat',view===5)
 actionShell()
 document.title=nav[view][0]+' · DDopS AI'
 const main=$('#main')
 const page=content=>'<section class="ws-page"><h1>'+esc(nav[view][0])+'</h1>'+content+'</section>'
 const empty=blank('No personal investigations yet.','Start with a redacted log, trace or code excerpt.','FolderOpen',btn('nav:5','Open agent','MessageSquare','primary'))
 if(view===5){
  main.innerHTML=actionPage()
  $('#workerStatus').textContent='Groq is unavailable. Check Connections.'
  $('.reviewPrivacy').textContent='Only attach authorized, redacted text. Groq receives the question, skill, excerpts and selected private MCP results.'
  $('#actionForm').insertAdjacentHTML('afterend','<div id="private-result" aria-live="polite"></div>')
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
  main.innerHTML='<section id="llmDesk" data-mode="'+surfaceTheme()+'"><div class="lmTop">'+btn('privateTheme','Switch theme','Settings')+'</div><div id="privatePlots" class="lmGrid"></div></section>'+page('<div class="ws-stats">'+u.windows.map(w=>'<article><strong>'+esc(w.label)+'</strong><p>'+w.count+' / '+w.requests+' requests</p><progress value="'+w.used+'" max="'+w.tokens+'"></progress><p>'+w.used+' / '+w.tokens+' tokens</p></article>').join('')+'</div><p>Limits include reservations. Charts use the latest 50 saved reports from the last hour.</p>'+personalRows.map(r=>{
    const g=r.evidence.find(e=>e.action==='groq')
    return '<a class="ws-item" href="/reports?run='+r.id+'">'+esc(r.title)+' · '+esc(r.model)+' · '+esc(r.tokens??'Unknown')+' tokens · '+(g?esc(g.ms)+' ms · HTTP '+esc(g.result):'Latency unavailable')+'</a>'
   }).join(''))
  paintPersonalCharts()
  return
 }
 if(view===9){main.innerHTML=page(personalLog());return}
 if(view===7||view===6){
  main.innerHTML=page('<article class="ws-list">'+(view===7?'Groq · '+(u.ready?'Configured':'Unavailable')+'<p>FedEx disabled. Shared MCP telemetry requires separate authorization.</p>':skillType==='skill'?'Attach a Markdown skill in the agent composer.':'Use Plugins in the composer to query your own investigation logs, traces and metrics.')+btn('nav:5','Open agent','MessageSquare')+'</article>')
  return
 }
 main.innerHTML=workspacePage(view,{desk,me,roles:rolesUI,phase:formatPhase,nav,icon,actions:btn})
}
function personalAnswer(r){
 return '<div class="answer" style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(r.answer)+'</div><p>'+esc(r.model)+' · '+esc(r.tokens??'Unknown')+' tokens</p>'+timeline((r.evidence||[]).map(e=>[e.action,exact(e.at)+' · '+e.result]))
}
function personalLog(){
 return '<section class="logArea"><details open><summary>'+icon('Activity',17)+'Investigation activity</summary>'+
 personalRows.flatMap(r=>r.evidence.map(e=>'<a class="ws-item" href="/reports?run='+r.id+'">'+esc(exact(e.at))+' · '+esc(e.action)+' · '+esc(e.result)+(e.trace?' · '+esc(e.trace):'')+'</a>')).slice(0,30).join('')+
 (!personalRows.length?'<p>No personal investigations yet.</p>':'')+'</details><label><input type="checkbox" id="with-account"> Include my five latest account events</label></section>'
}
async function personalSubmit(question){
 const target=$('#private-result'),send=$('#actionForm .send')
 if(!question.trim()&&!selectedFiles.length)return $('#query').focus()

 requesting=true;send.disabled=true
 target.textContent='Submitting investigation…'
 try{
  const evidence=(await Promise.all(selectedFiles.map(file=>file.text()))).join('\n')
  const r=await accountAPI('personal-ask',{question:question.trim()||'Investigate this excerpt',agent:focusAgent,evidence,skill:reviewSkill?.text,tools:reviewPlugin?.tools,account:$('#with-account').checked})
  target.innerHTML=personalAnswer(r)+'<a class="ws-link" href="/reports?run='+r.id+'">Open report</a>'
  draft='';$('#query').value='';clearReview();updateReview()
  target.scrollIntoView({block:'nearest'})
 }catch(e){target.textContent=e.message}
 finally{requesting=false;send.disabled=false}
}
function personalClick(key,v){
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
 const go=i=>location.assign(urlFor(i,skillType))
 if(key==='nav')return +v===8?location.assign('/settings/profile'):privatePages.includes(+v)&&go(+v)
 if(key==='account')return location.assign('/settings/profile')
 if(key==='fresh')return go(5)
 if(key==='history')return go(13)
 if(key==='usage')return go(12)
 if(key==='refresh')return location.reload()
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
 for(const r of personalRows){
  const g=r.evidence.find(e=>e.action==='groq')
  if(!g||g.at<start*1000)continue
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
