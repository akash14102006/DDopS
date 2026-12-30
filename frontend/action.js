import {Ellipsis as ChatMore,Pin as ChatPin,PinOff as ChatUnpin,Pencil as ChatEdit,Lock as ChatLock,LockOpen as ChatUnlock,Trash2 as ChatTrash,Link as ChatLink,Share as ChatShare,Archive as ChatArchive,ArchiveRestore as ChatRestore,FolderInput as ChatMove,FolderMinus as ChatRemove,MessageSquare,GitFork,ArrowRight,Scale,FolderOpen,CodeXml,ChevronsLeft,PanelRight,ChartNoAxesColumn,Settings,Database,ChevronDown as Down} from 'lucide'
Object.assign(icons,{ChatMore,ChatPin,ChatUnpin,ChatEdit,ChatLock,ChatUnlock,ChatTrash,ChatLink,ChatShare,ChatArchive,ChatRestore,ChatMove,ChatRemove,MessageSquare,TriangleAlert,GitFork,ArrowRight,Scale,FolderOpen,CodeXml,ChevronsLeft,PanelRight,ChartNoAxesColumn,Settings,Database})
const rolesUI={auto:['Auto agent','Bot'],log:['Logs','FileText'],metric:['Metrics','ChartNoAxesColumn'],trace:['Traces','GitFork'],sql:['Database','Database'],api:['API','CodeXml'],code:['Code','SquareTerminal'],delivery:['Delivery','Box'],judge:['Judge','Scale']}
const cube=`<svg viewBox="0 0 100 112" class="cube" aria-hidden="true"><path fill="#eddbff" d="M50 0 98 28 50 56 2 28Z"/><path fill="#dfb9ff" d="M50 0 98 28 50 56Z"/><path fill="#bc77ff" d="M2 28 50 56 50 112 2 84Z"/><path fill="#791ce3" d="M2 84 50 56 50 112Z"/><path fill="#a951fa" d="M98 28 98 84 50 112 50 56Z"/><path fill="#9232ec" d="M50 56 98 84 50 112Z"/></svg>`

let focusAgent='auto',modelChoice=hostedModel,selectedFiles=[],draft='',alertFilter='active',alertChoice='',requesting=false,chatStream,chatVersion=0,streamLost=false,menuOpen=true,actionPanel='usage',lastPoll=0,polling=false
const uploadIndexes=new Map()
const shortTime=t=>new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const openCase=c=>['open','investigating'].includes(c.state)
const pending=r=>['queued','submitting','running','interrupted'].includes(r?.state)
const labelCase=c=>({'api.me':'Sign-in check','api.ops.fedex':'Carrier setup','api.ops.overview':'Overview','api.ops.settings':'Settings','api.session':'Sign-in','sqlite.read':'Database read','sqlite.write':'Database update'}[c.operation]||c.operation.replace(/^api\./,'').replaceAll('.',' '))
const readable=q=>q.replace(/\s*\(E\d+\)/g,'').trim()
const fmtAgent=n=>rolesUI[n]?.[0]||({file:'Files',planner:'Coordinator',diagnosis:'Diagnosis',reporter:'Report',human:'Review',correlation:'Connections',specialist:'Specialist',workflow:'Coordinator',heartbeat:'Updates'}[n]||n)
const moreAgents=()=>Object.entries(rolesUI).slice(1)
function actionShell(){
 const shortcuts=me.personalWorkspace?[[5,'MessageSquare'],[13,'FolderOpen'],[11,'GitFork'],[12,'ChartNoAxesColumn']]:[[5,'MessageSquare'],[3,'Bell'],[11,'GitFork'],[1,'Package'],[2,'MapPin']]
 const links=me.personalWorkspace?[[12,'LLM observability','ChartNoAxesColumn'],[11,'Knowledge graph','GitFork'],[9,'Website telemetry','Activity'],[2,'Tracking map','MapPin']]:[...((me.role==='admin')?[[12,'LLM observability','ChartNoAxesColumn']]:[]),[3,'Alerts','Bell'],[11,'Knowledge graph','GitFork'],[0,'Delivery overview','ChartNoAxesColumn'],[1,'Deliveries','Package'],[2,'Tracking map','MapPin'],[4,'Tasks','ListChecks']]
 const go=(i,label,ic)=>btn('nav:'+i,label,ic,view===i?'chosen':'')
 const recent=desk.runs.filter(r=>r.kind==='manual'&&r.actor===me.actor&&!r.archived).slice(0,12)
 $('#rail').innerHTML=`<div class="dock"><button data-a="nav:5" class="brand" aria-label="DDopS AI">${cube}DDopS<br>AI</button>${shortcuts.map(([i,ic])=>btn('nav:'+i,'',ic,view===i?'chosen':'',nav[i][0])).join('')}<div class="spacer"></div>${ib('nav:8','Settings','Settings')}${ib('account','UserRound','Account')}</div>
 <aside class="tray"><div class="trayTop">DDopS Action${ib('fold','ChevronsLeft','Collapse navigation')}</div>${btn('fresh','New investigation','Plus','newRun')}
 <div class="trayScroll"><button data-a="expandAgents" class="${view===5?'chosen':''}" aria-expanded="${menuOpen}">${icon('MessageSquare')}Agent workspace${icon(menuOpen?'ChevronDown':'ChevronRight',15)}</button>
 ${menuOpen?'<div class="branches">'+btn('nav:5','Chat','MessageSquare')+go(13,'Investigations','FolderOpen')+btn('history','Run history','History')+'</div>':''}
 ${links.map(args=>go(...args)).join('')}${recent.length?'<div class="recent"><strong>Recent</strong>'+recent.map(recentRow).join('')+'</div>':''}</div>
 <div class="trayBase">${go(8,'Settings','Settings')}${go(7,'Connections','Plug')}</div></aside>`
 $('#bar').innerHTML=`${ib('fold','PanelLeft','Navigation')}<strong class="barName">${icon(view===5?'MessageSquare':nav[view][1],21)}${esc(nav[view][0])}</strong><span class="spacer"></span><span id="connection" class="connection" aria-live="polite"></span>${view===5?btn('history','History','History')+btn('usage','Usage','Layers'):ib('refresh','RefreshCw','Refresh data')+btn('nav:5','Ask an agent','MessageSquare','primary')}`
 enhanceShell({me,view,desk,icon,btn,kind:skillType})
 if(me.personalWorkspace)$('#connection').remove()
 else connected()
}



function modelOptions(){
 const choices=catalog(desk.sources)
 if(!choices.length)return '<option disabled selected value="">Offline</option>'
 return choices.map(([k,v])=>'<option value="'+esc(k)+'" '+(modelChoice===k?'selected':'')+'>'+esc(v)+'</option>').join('')
}
let reviewSkill,reviewPlugin
const reviewSkills=['# Root cause\nSeparate observations from hypotheses. Identify the missing proof and a read-only validation step.','# Latency\nCompare request durations and pinpoint the slowest observed operation.']
const reviewPlugins=[{name:'Request trail',tools:['recent_logs','recent_traces']},{name:'Traffic',tools:['recent_metrics']},{name:'All signals',tools:['recent_logs','recent_traces','recent_metrics']}]
function clearReview(){selectedFiles=[];reviewSkill=reviewPlugin=undefined}
function reviewReceipt(r){
 const e=r.extensions
 return [e?.skill&&'Skill · '+e.skill,e?.plugin&&'MCP · '+e.plugin,...Object.entries(e?.tools||{}).map(([k,n])=>k.slice(7)+' '+n)].filter(Boolean).join(' · ')
}
function composer(){
 return `<form id="actionForm"><div id="fileChips">${fileChips()}</div>
 <textarea aria-label="Investigation question" id="query" rows="2" maxlength="400" placeholder="${pending(activeThread)?'Analyzing…':'Describe an issue or attach files…'}">${esc(draft)}</textarea>
 <div class="reviewTools">
 ${btn('attach:files','Files','Paperclip')}${btn('attach:skills','Skills','BookOpen')}${btn('attach:plugins','Plugins','Plug')}
 <div class="attachMenu" hidden></div></div>
 <input hidden type="file" id="skillInput" accept=".md">
 <input hidden type="file" id="pluginInput" accept=".json">
 <div class="composeTools"><input hidden id="files" type="file" multiple><input hidden id="folder" type="file" webkitdirectory multiple>
 <label class="pick">${icon(rolesUI[focusAgent][1])}<select aria-label="Choose agent" id="focusAgent">${Object.entries(rolesUI).map(([k,[v]])=>'<option value="'+k+'" '+(focusAgent===k?'selected':'')+'>'+v+'</option>').join('')}</select></label>
 <label class="pick">${icon('Box')}<select aria-label="Investigation model" id="modelChoice">${modelOptions()}</select></label>
 <span class="spacer"></span>${pending(activeThread)?ib('stopChat','Pause','Cancel investigation'):'<button type="submit" aria-label="Investigate" class="send" '+(requesting||!catalog(desk.sources).length?'disabled':'')+'>'+icon('ArrowRight',23)+'</button>'}</div>
 </form>`
}
function fileChips(){
 const tags=selectedFiles.map((f,i)=>btn('unfile:'+i,f.name,'X'))
 if(reviewSkill)tags.push(btn('unfile:skill','Skill · '+reviewSkill.title,'X'))
 if(reviewPlugin)tags.push(btn('unfile:plugin','MCP · '+reviewPlugin.name,'X'))
 return tags.length?'<div class="fileTags">'+tags.join('')+'</div>':''
}
function reviewMenu(type){
 const menu=$('.attachMenu')
 if(!menu.hidden&&menu.dataset.page===type){menu.hidden=true;return}
 menu.dataset.page=type
 menu.innerHTML=type==='files'?btn('pickFiles','Add files','Paperclip')+btn('pickFolder','Review folder','FolderOpen')+'<small>Code, logs or text · '+(me.personalWorkspace?'2,400 bytes total':'3.5 MB total')+'</small>':
 type==='skills'?reviewSkills.map((s,i)=>btn('useSkill:'+i,s.split('\n')[0].slice(2),'BookOpen')).join('')+btn('pickSkill','Upload skill (.md)','Upload')+'<small>Short Markdown instructions for this run</small>':
 reviewPlugins.map((p,i)=>btn('usePlugin:'+i,p.name,'Plug')).join('')+btn('pickPlugin','Upload plugin (.json)','Upload')+'<small>Read-only MCP · logs, traces, metrics</small>'
 menu.hidden=false
}
function updateReview(){
 if($('.attachMenu'))$('.attachMenu').hidden=true
 if($('#fileChips'))$('#fileChips').innerHTML=fileChips()
}
async function importReview(file,skill){
 if(!file)return
 if(file.size>4096)return notify('Choose a file under 4 KB.')
 const text=(await file.text()).trim()
 if(skill){
  const title=text.match(/^(?:# |name: )(.+)/m)?.[1]?.trim()
  if(!title||title.length>60)return notify('Start the skill with a short Markdown heading or name.')
  reviewSkill={title,text}
 }else{
  let p
  try{p=JSON.parse(text)}catch{return notify('Select a JSON plugin manifest.')}
  if(typeof p?.name!=='string'||!p.name.trim()||p.name.length>60||!Array.isArray(p.tools)||!p.tools.length||
     p.tools.some(t=>!reviewPlugins[2].tools.includes(t))||new Set(p.tools).size!==p.tools.length||Object.keys(p).some(k=>!['name','tools'].includes(k)))return notify('Use name and tools only. Supported tools are recent_logs, recent_traces and recent_metrics.')
  reviewPlugin=p
 }
 updateReview()
}
document.addEventListener('click',e=>{if($('.attachMenu')&&!e.target.closest('.reviewTools'))$('.attachMenu').hidden=true})
function actionPage(){
 const r=activeThread
 return `<section class="actionHome ${r?'inChat':''}">${r?'<div id="reply">'+resultPanel(r)+'</div>':'<div class="halo">'+cube+'</div><h1>Agent workspace</h1>'}
 ${r?logArea(r):''}
 ${composer()}

 <p id="workerStatus" role="status" ${catalog(desk.sources).length?'hidden':''}>Worker unavailable. Retrying… Check Connections if this continues.</p>
 <p class="reviewPrivacy" ${catalog(desk.sources).length&&modelChoice===hostedModel?'':'hidden'}>Groq receives your question, skill instructions and filtered evidence.</p>
 <div class="specialists">${moreAgents().map(([k,[label,ic]])=>`<button data-a="focus:${k}" ${pending(r)||requesting?"disabled":""} aria-pressed="${focusAgent===k}" title="Investigate ${label}">${icon(ic,23)}${label}</button>`).join('')}</div>
 ${r?'':logArea(r)}</section>`
}







const rulesUI={database_connection:'Database connection failed',database_lock:'Database busy',database_schema:'Missing database table or field',database_constraint:'Database rejected a change',server_error:'Server error',access_denied:'Access denied',service_timeout:'Request timed out',application_error:'Application error',empty_handler:'An error may go unnoticed',syntax:'Source could not be parsed',invalid_json:'Unreadable structured record',display_mismatch:'Delivery scan differs from the customer view',missed_update:'Recorded update deadline missed'}
function safeAssessment(o){
 const h=o?.ai?.data?.hypothesis
 if(!h||o.report.unsupported||o.report.ai_assessment==='contradicted')return false
 const bad=o.evidence.filter(e=>Number(e.status)>=400)
 if(bad.length&&/all .*?(?:succeed|success|2xx)|no (?:errors?|failure|denial)|healthy|normal operation/i.test(h))return false
 if(bad.some(x=>[401,403].includes(x.status))&&/missing|invalid|expired|misconfigur|caused by|due to|because|lack|credentials?|tokens?|headers?/i.test(h))return false
 return true
}
function plain(r){
 const f=r.facts||{},o=r.output,a=o?.ai?.data,b=r.batch,m=o?.report
 const lines=[]
 if(r.llm_failure){
  const x=r.llm_failure
  lines.push([x.vendor,x.model,x.agent,x.http?'HTTP '+x.http:null,x.status.replaceAll('_',' ')].filter(Boolean).join(' · '))
  if(safeAssessment(o)&&m?.recommendation)lines.push('Resolution and validation · '+m.recommendation.read_only_check)
  if(!x.trace)lines.push('No trace was retained for this request.')
  if(!m?.recommendation&&a?.next_read&&safeAssessment(o)&&/^(Inspect|Compare) /i.test(a.next_read))lines.push('Suggested validation · '+a.next_read.replace(/\bE(\d+)\b/g,(_,n)=>'record '+n))
 }else if(b){
  const index=uploadIndexes.get(r.id)
  lines.push('Reviewed '+b.files+(b.files===1?' file':' files')+' and '+money(b.lines)+' lines. '+b.dependencies+' local imports found.'+(b.angular?' Angular references appear in '+b.angular+' files.':''))
  const findings=Object.entries(b.counts)
  lines.push(...findings.map(([k,v])=>(rulesUI[k]||k)+' × '+v))
  if(/import|link|architect|connection|dependenc/i.test(r.question)){
   lines.push(b.edges.length+' local connection'+(b.edges.length===1?'':'s')+' identified within this selection.')
   for(const [from,to] of b.edges.slice(0,6))lines.push((index?.[from-1]||'File '+from)+' uses '+(index?.[to-1]||'File '+to))
  }
  if(!findings.length)lines.push('No matching error pattern was found. This review does not run your project.')
  for(const x of b.examples.slice(0,9))lines.push((index?.[x.n-1]||'File '+x.n)+' · '+(['display_mismatch','missed_update'].includes(x.rule)?'record ':'line ')+x.line+' · '+(rulesUI[x.rule]||x.rule))
 }else if(r.delivery_query){
  lines.push(f.deliveryEvents?f.deliveryEvents+' scans on file. The latest recorded scan was '+exact(f.to)+'.':(f.feed||'No recorded scans')+'. A delay cannot be confirmed.')
  for(const ev of (o?.evidence||[]).filter(e=>e.signal==='delivery').slice(-8))lines.push(shortTime(ev.observed_at)+' · '+ev.stage.replaceAll('_',' ')+(ev.customer_stage?' · Customer view '+ev.customer_stage.replaceAll('_',' '):''))
 }else if(f.heartbeat)lines.push('No update received by '+exact(f.due)+'.')
 else if(f.windowRequests!=null&&['auto','judge','api','log','trace'].includes(r.agent)){
  if(!r.target)lines.push('Website · '+f.windowErrors+' of '+f.windowRequests+' requests returned errors in the last '+r.minutes+' minutes.')

  if(r.memory?.length)lines.push(r.memory.length+' earlier case'+(r.memory.length===1?'':'s')+' affected this operation.')
  if(r.changes?.length)lines.push(r.changes.length+' settings events occurred during the window. Their impact is unknown.')
 }
 if(!o){if(r.state==='failed')lines.push('The investigation failed before the report was saved.');return lines}
 const rows=o.evidence||[]
 if(r.agent==='metric'){
  const counters=(o.sections?.metric?.counters||[]).filter(c=>c.key[3]==='all')
  if(counters.length)lines.push(counters.map(c=>c.key[2]+' · '+money(c.latest)+(c.change!=null?' (+'+money(c.change)+')':'')).join('   /   '))
 }
 if(!r.llm_failure&&['api','trace','log','auto','judge','sql','code'].includes(r.agent)&&!r.batch&&!r.delivery_query){
  const issue=rows.find(x=>x.sql_code||x.level==='ERROR'||Number(x.status)>=400)
  if(issue){
   const where=r.locations?.[issue.id]
   if([401,403].includes(issue.status)&&!safeAssessment(o))lines.unshift('Access was denied on '+issue.group+'. These records do not establish why.')
   lines.push([issue.service,issue.method,issue.group,issue.sql_code||issue.level,Number(issue.status)>=400?'HTTP '+issue.status:null,where].filter(Boolean).join(' · '))
  }
 }
 if(a&&(!b||b.examples.length)&&safeAssessment(o)){
  lines.unshift((m.ai_assessment==='supported'?'Agent assessment · ':'Unconfirmed assessment · ')+readable(a.hypothesis))
  if(a.gap&&!/^(none|n\/a|unknown)\.?$/i.test(a.gap)&&m.ai_assessment==='supported'&&!/headers?|token|credentials?/i.test(a.gap))lines.push(readable(a.gap))
 }else if(a&&!safeAssessment(o)&&m.ai_assessment==='supported')lines.push('The proposed explanation was withheld because these records do not support it.')

 if(m.ai_assessment==='possible_false_alarm')lines.push('Possible false alarm. Check whether the denied request was expected before closing the case.')
 else if(m.ai_assessment==='contradicted')lines.push('The second review disagreed. No cause was confirmed.')
 else if(m.ai_assessment==='insufficient'&&(!b||b.examples.length))lines.push('The evidence is incomplete. No cause was confirmed.')
 if(r.model==='evidence'&&o.ai?.status==='no_model_configured')lines.push('Evidence only · No language model ran.')
 for(const x of [o.ai,o.judge])if(x?.status&&!(r.model==='evidence'&&x.status==='no_model_configured')&&!['responded','no_evidence','skipped','not_requested'].includes(x.status))lines.push((x===o.ai?'Analysis':'Review')+' unavailable · '+x.status.replaceAll('_',' ')+((x.provider_error||r.provider_error)==='output_parse_failed'?' · Groq could not parse the model output. The website logs are still available.':x.provider_error?' · '+x.provider_error.replaceAll('_',' '):'')+(x.retry_seconds?' · retry after '+new Date(Date.parse(r.events.findLast(e=>e.detail?.status===x.status)?.at||r.created)+x.retry_seconds*1000).toLocaleString():''))
 if(m.unsupported&&m.ai_assessment!=='insufficient')lines.push('The proposed explanation could not be verified against these records.')
 if(!o.evidence?.length&&!r.delivery_query)lines.push('No matching evidence for this agent.')
 return lines
}















function resultPanel(r){
 const running=pending(r)
 return `<div class="askBubble">${esc(r.question)}</div><div class="answerHead">${cube}<b>DDopS Action</b><span role="status">${esc(streamLost?'Connection interrupted':r.state==='archived'?'Archived report · Read only':formatPhase(r.state))}</span><span id="modelActivity"></span></div>
 ${r.extensions?'<p class="reviewReceipt">'+esc(reviewReceipt(r))+'</p>':''}${progressUI(r)}<div class="humanText">${running?'':plain(r).map(line=>'<p>'+esc(line)+'</p>').join('')}</div>
 ${r.batch&&uploadIndexes.has(r.id)?'<details><summary>Files reviewed</summary>'+uploadIndexes.get(r.id).map((path,i)=>'<p>File '+(i+1)+' · '+esc(path)+'</p>').join('')+'</details>':''}
 ${r.batch?.edges?.length?'<details><summary>Project connections</summary>'+r.batch.edges.map(([a,b])=>'<p>'+esc(uploadIndexes.get(r.id)?.[a-1]||'File '+a)+' → '+esc(uploadIndexes.get(r.id)?.[b-1]||'File '+b)+'</p>').join('')+'</details>':''}
 <div class="actions">${streamLost||r.state==='unavailable'?btn('chat:'+r.id,'Reconnect','RefreshCw'):''}${!running&&r.output?btn('inspectRun',r.state==='awaiting_review'?'Review evidence':'Evidence','ClipboardCheck')+btn('exportRun','Download report','Download'):''}</div>`
}
async function openChat(id){
 if($('#modal').open)close()
 const version=++chatVersion
 chatStream?.close()
 streamLost=false
 const r=await ops('investigations/'+id)
 if(version!==chatVersion)return
 if(r.agent&&rolesUI[r.agent])focusAgent=r.agent
 activeThread=r
 if(location.pathname!=='/investigations/'+id)history.pushState(null,'','/investigations/'+id)
 view=5;document.body.classList.remove('open')
 sessionStorage.setItem('ddops-thread',id)
 draw()
 if(!pending(r))return
 const s=chatStream=new EventSource('/api/ops/investigations/'+id+'/events')
 function paint(){
  if(version!==chatVersion||view!==5||!$('#reply'))return s.close()
  const expanded=$('.agentNotebook')?.open
  $('#reply').innerHTML=resultPanel(r)
  if(expanded===false&&$('.agentNotebook'))$('.agentNotebook').open=false
  modelActivity(r.events,!streamLost&&s.readyState===EventSource.OPEN)

 }
 s.onopen=()=>{streamLost=false;paint()}
 s.onerror=()=>{streamLost=true;paint()}
 s.onmessage=async ev=>{
  if(version!==chatVersion||view!==5)return s.close()
  const x=JSON.parse(ev.data)
  if(x.node!=='workflow'&&r.events.some(e=>e.seq===x.seq))return
  r.events.push(x)
  if(x.detail?.receipt)websiteFeed.refreshCaps?.()
  if(x.phase==='started')r.state='running'
  if(x.node==='workflow'){
   s.close();modelActivity([],false)
   await syncDesk()
   if(version===chatVersion&&view===5)openChat(id).catch(error)
  }else paint()
 }
}
async function submitAction(question,target=null,minutes=15){
 if(requesting)return
 if(me.personalWorkspace)return personalSubmit(question)
 const chosen=selectedFiles.slice(),skill=reviewSkill?.text,plugin=reviewPlugin
 if(!catalog(desk.sources).some(([id])=>id===modelChoice))return notify('Worker unavailable. Check Connections and retry.')
 if(skill&&modelChoice==='evidence')return notify('Choose a language model to use a skill.')

 question=question?.trim()||(chosen.length?'File review':rolesUI[focusAgent][0])
 requesting=true
 const send=$('#actionForm .send')
 if(send)send.disabled=true
 try{
  const files=chosen.length?await Promise.all(chosen.map(async f=>({path:f.webkitRelativePath||f.name,text:await f.text()}))):undefined

  const payload={question,key:crypto.randomUUID(),minutes,agent:focusAgent,model:modelChoice,files,target,skill,plugin}
  const {run_id}=await ops('investigations',payload)
  if(files)uploadIndexes.set(run_id,files.map(f=>f.path))

  if(uploadIndexes.size>25)uploadIndexes.delete(uploadIndexes.keys().next().value)
  if(focusAgent==='log'){websiteFeed.paused=false;websiteFeed.expanded=true}
  draft='';clearReview();requesting=false
  await openChat(run_id)
 }finally{requesting=false;if(send)send.disabled=!catalog(desk.sources).length}
}
function addSelection(files){
 const allowed=Array.from(files).filter(f=>/\.(ts|tsx|js|jsx|mjs|cjs|py|java|cs|go|rb|php|rs|json|ndjson|jsonl|txt|log|csv|md|sql|yaml|yml|xml|html|css|scss|vue|properties)$/i.test(f.name)&&!/(?:^|\/)(?:\.|node_modules\/|dist\/|build\/|coverage\/|target\/)|credential|private[-_]?key|secrets?\.|passwords?\.|(?:package-lock|yarn.lock|pnpm-lock)/i.test(f.webkitRelativePath||f.name))
 const all=[...selectedFiles,...allowed]
 if(me.personalWorkspace&&all.reduce((n,f)=>n+f.size,0)>2400)return notify('Attach up to 2,400 bytes of redacted text.')
 if(all.length>300||all.some(f=>f.size>750000)||all.reduce((a,f)=>a+f.size,0)>3500000)return notify('Select up to 300 files, 750 KB each and 3.5 MB total.')
 selectedFiles=all
 $('#fileChips').innerHTML=fileChips()
 if(files.length!==allowed.length)notify((files.length-allowed.length)+' unsupported or private files skipped.')
}
document.addEventListener('submit',e=>{if(e.target.id==='actionForm'){e.preventDefault();submitAction(draft).catch(error)}})
document.addEventListener('input',e=>{if(e.target.closest('#actionForm')&&e.target.id==='query')draft=e.target.value})
document.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.target.matches('#actionForm textarea')){
  e.preventDefault();if(!pending(activeThread))submitAction(draft).catch(error)
 }
 if(e.key==='Escape'){document.body.classList.remove('open');if($('.attachMenu'))$('.attachMenu').hidden=true}
})
document.addEventListener('change',e=>{
 const el=e.target
 if(['skillInput','pluginInput'].includes(el.id)){importReview(el.files[0],el.id==='skillInput').catch(error);el.value=''}
 if(['files','folder'].includes(el.id)){addSelection(el.files);el.value=''}
 if(el.id==='focusAgent'){focusAgent=el.value;if(!me.personalWorkspace)draw()}
 if(el.id==='modelChoice'){modelChoice=el.value;if(!me.personalWorkspace)draw()}
})
document.addEventListener('dragover',e=>{if(e.target.closest('#actionForm,.triageDrop'))e.preventDefault()})
document.addEventListener('drop',e=>{
 const area=e.target.closest('#actionForm,.triageDrop')
 if(!area)return
 e.preventDefault()
 if(area.id==='actionForm')addSelection(e.dataTransfer.files)
 else{
  const c=desk.cases.find(c=>c.id===e.dataTransfer.getData('text/ddops-case'))
  if(c)startCase(c).catch(error)
 }
})
document.addEventListener('dragstart',e=>{const id=e.target.closest('[data-case]')?.dataset.case;if(id)e.dataTransfer.setData('text/ddops-case',id)})


const risk=c=>c.severity==='High'?'High':c.items.some(x=>/session check denied|switch conflict/i.test(x.reason))?'Possible false alarm':'Needs review'
function alertList(){
 const cases=desk.cases.filter(c=>alertFilter==='all'||alertFilter==='active'&&openCase(c)||alertFilter==='high'&&c.severity==='High'||alertFilter==='possible'&&risk(c)==='Possible false alarm'||alertFilter==='silent'&&['heartbeat','gap','delivery'].includes(c.category))
 const selected=cases.find(c=>c.id===alertChoice)||cases[0]
 const filters=[['active','Active'],['high','High priority'],['silent','Missing updates'],['possible','Possible false alarms'],['all','All']]
 return `<div class="alertTabs">${filters.map(([k,v])=>btn('alertFilter:'+k,v,'',k===alertFilter?'chosen':'')).join('')}</div>
 <div class="inbox"><div class="alertsList">${cases.map(c=>`<button draggable="true" data-case="${c.id}" class="${c===selected?'selected':''}" data-a="alertSelect:${c.id}">
 <i class="severity ${c.severity==='High'?'red':''}"></i><div><strong>${esc(labelCase(c))}</strong><small>${esc(risk(c))} · ${c.count} ${c.count===1?'event':'events'}</small></div><time>${shortTime(c.last_at)}</time></button>`).join('')||blank(desk.partial?'Source unavailable':'No matching alerts','Change the filter to see more.','Bell')}</div>
 <div class="caseDetail">${selected?caseView(selected):''}<div class="triageDrop">${icon('GitFork')} Drag an alert here to investigate its latest request</div></div></div>`
}
function caseView(c){
 const item=c.items[0],trace=item?.trace
 const linked=c.investigation?{id:c.investigation}:desk.runs.find(x=>x.target===trace&&trace)
 const prior=desk.cases.filter(x=>x.id!==c.id&&x.operation===c.operation&&x.last_at<c.first_at)
 const related=(desk.graph||[]).filter(([a])=>a==='trace:'+trace).map(([,b])=>labelCase({operation:b.slice(10)}))
 const why=c.operation==='Delivery display mismatch'?'A scan records delivery but the customer view shows a different status. Compare the scan time with the last refresh.':({delivery:'Check the last recorded scan and expected update. A missing scan does not confirm a delay.',heartbeat:'The expected update did not arrive by its deadline.',gap:'A related observation is missing. Verify collection before assuming a service outage.'}[c.category]||item?.reason||'Cause not established.')
 return `<div class="caseHeading">${tag(risk(c),c.severity==='High'?'orange':'purple')}${tag(c.state)}</div><h2>${esc(labelCase(c))}</h2><p>${esc(why)}</p>
 <div class="flowPath"><span>${['heartbeat','delivery'].includes(c.category)?'Dispatch':'Website'}</span>→<span>${esc(labelCase(c))}</span>${related.map(x=>'→<span>'+esc(x)+'</span>').join('')}</div>
 <small>Observed calls · cause unconfirmed</small>
 <h3>What happened</h3>${timeline([['First seen',exact(c.first_at)],['Latest event',exact(c.last_at)],['Previous incidents',prior.length?prior.length+' earlier case'+(prior.length===1?'':'s')+' for this operation':'No earlier cases found']])}
 <div class="actions">${trace&&!c.investigation?btn('caseRun:'+c.id,'Investigate','Search','primary'):''}${linked?btn('chat:'+linked.id,'Latest report','FileText'):''}${btn('caseState:'+c.id,'Change state','ClipboardCheck')}</div>
 <details><summary>${c.count} recorded attempts</summary>${c.items.map(x=>'<div class="attempt">'+esc(shortTime(x.at))+(x.trace?btn('evidence:'+x.trace,'Evidence','ArrowUpRight','link'):'')+(x.review&&can('manage')?btn('diagnostic:'+x.id,x.review,'ClipboardCheck','link'):'')+'</div>').join('')}</details>`
}
function alertCount(){
 const s=desk.sources
 return (desk.open??'—')+' active · '+(desk.proposals??'—')+' awaiting review · '+(s.watcher?'Checked '+shortTime(s.watcher):'Waiting for monitor')
}
function alertPage(){
 return `<div class="pageIntro"><div><h1>Alerts & diagnosis</h1><p id="alertCount">${esc(alertCount())}</p></div>${actions(can('create')?btn('alertfile','Import alert','Upload'):'',btn('nav:5','Ask an agent','MessageSquare','primary'))}</div>
 <div id="liveAlerts">${alertList()}</div>
 <details class="extra"><summary>Other alerts & delivery exceptions</summary>${alertsPage()}</details>`
}
function memoryPage(){
 if(!privateDesk())return ''
 return '<section class="signalViewport"><iframe src="/ops/graph/" title="Interactive 3D knowledge graph of operational evidence" allow="fullscreen"></iframe></section>'
}








function actionSettings(){
 const items=[['usage','Usage & cost','ChartNoAxesColumn'],['models','AI models','Box'],['tools','Data sources','Plug'],['other','Advanced','SlidersHorizontal']]
 const s=desk.sources,i=s.infra||{}
 return `<div class="pageIntro"><h1>Workspace settings</h1>${me.account?btn('account','Account settings','UserRound'):''}${can('manage')?btn('nav:10','Admin','ShieldCheck'):''}</div><div class="settingsGrid"><div>${items.map(([k,l,ic])=>btn('settingTab:'+k,l,ic,k===actionPanel?'chosen':'')).join('')}</div><article class="settingsBody">
 <h2>${items.find(x=>x[0]===actionPanel)[1]}</h2>
 ${actionPanel==='usage'?'<div id="usageLive">'+usagePanel()+'</div>':actionPanel==='models'?'<label>Investigation model<select id="modelChoice">'+modelOptions()+'</select></label>'+timeline([['Groq · GPT OSS 20B',s.companion?.groq?.configured?'Configured':'Not configured'],['Local Qwen',s.modelReceipt?.model?.includes('Qwen')?'Inference receipt recorded':'No recent Qwen receipt'],['Ollama API',i.provider?.length?i.provider.join(', '):'No models found on this computer'],['Privacy','Groq receives your question and filtered evidence. Raw attachments stay local.']]):actionPanel==='tools'?timeline([['Website',s.index?exact(s.index.last_event):'No events'],['MCP tools',s.lastTool?'Last read '+exact(s.lastTool.at):'No confirmed read'],['Neo4j',i.neoAt?exact(i.neoAt):'Unavailable'],['Prometheus',i.promAt?'Last scrape '+exact(i.promAt):i.metricsIssue||'No scrape verified'],['Delivery',s.feed||'Unavailable']])+actions(btn('nav:7','Connections','Plug'),btn('nav:6','Skills & plugins','Layers'),can('manage')?btn('nav:9','Website telemetry','Activity'):''):prefs()}
 </article></div>`
}
async function startCase(c){
 if(c?.investigation)return openChat(c.investigation)
 if(!c?.items?.[0]?.trace)return notify('This alert has no linked request.')
 focusAgent='auto';clearReview();activeThread=null
 await submitAction(labelCase(c),c.items[0].trace)
}
async function actionClick(key,v){
 switch(key){
 case 'fold':{
  const mobile=matchMedia('(max-width:1000px)').matches
  const folded=document.body.classList.toggle(mobile?'open':'narrow')
  if(!mobile)localStorage.setItem('ddops-fold',folded?'1':'0')
  return
 }
 case 'expandAgents':menuOpen=!menuOpen;actionShell();return
 case 'fresh':chatVersion++;chatStream?.close();activeThread=null;clearReview();draft='';focusAgent='auto';sessionStorage.removeItem('ddops-thread');return goto(5)
 case 'history':return historyDrawer()
 case 'usage':if((me.role==='admin')){lm.tab=me.guest?'Metrics':'Activity';return goto(12)}modal('Usage & cost','<div id="usageLive">'+usagePanel()+'</div>');return updateUsage()
 case 'chatMenu':return chatMenu(v)
 case 'library':return libraryAction(v)
 case 'editChat':return editChat(v)
 case 'copyChat':return copyChat(v)
 case 'archived':return historyDrawer(true)

 case 'focus':if(!pending(activeThread)&&!requesting){focusAgent=v;return submitAction(draft)}return
 case 'attach':return reviewMenu(v)
 case 'pickSkill':case 'pickPlugin':updateReview();$(key==='pickSkill'?'#skillInput':'#pluginInput').click();return
 case 'useSkill':reviewSkill={title:reviewSkills[v].split('\n')[0].slice(2),text:reviewSkills[v]};return updateReview()
 case 'usePlugin':reviewPlugin=reviewPlugins[v];return updateReview()
 case 'unfile':
  if(v==='skill')reviewSkill=undefined
  else if(v==='plugin')reviewPlugin=undefined
  else selectedFiles.splice(Number(v),1)
  return updateReview()
 case 'pickFolder':case 'pickFiles':$('.attachMenu').hidden=true;$(key==='pickFolder'?'#folder':'#files').click();return
 case 'chat':case 'thread':draft='';clearReview();return openChat(v)
 case 'stopChat':modelActivity([],false);await ops('investigations/'+activeThread.id+'/cancel',{});return openChat(activeThread.id)
 case 'inspectRun':return thread(activeThread.id)
 case 'exportRun':{
 const r=activeThread
 return download('Investigation-'+r.id.slice(0,8)+'.txt',['DDopS Action',r.question,exact(r.created),formatPhase(r.state),'',reviewReceipt(r),...plain(r),'',...(r.batch?.edges||[]).map(([a,b])=>(uploadIndexes.get(r.id)?.[a-1]||'File '+a)+' uses '+(uploadIndexes.get(r.id)?.[b-1]||'File '+b)),'','Evidence',...(r.output?.evidence||[]).map(x=>[x.signal,x.rule||x.group||x.event||x.stage||x.metric,x.status,x.ref].filter(Boolean).join(' · '))].join('\r\n'))
 }


 case 'memory':alertChoice=v;alertFilter='all';return goto(3)
 case 'alertSelect':alertChoice=v;$('#liveAlerts').innerHTML=alertList();return
 case 'alertFilter':alertFilter=v;alertChoice='';$('#liveAlerts').innerHTML=alertList();return
 case 'caseRun':return startCase(desk.cases.find(c=>c.id===v))
 case 'settingTab':actionPanel=v;draw();return
 }
}
const actionKeys='fold expandAgents fresh history usage chatMenu library editChat copyChat archived focus attach unfile useSkill usePlugin pickSkill pickPlugin pickFolder pickFiles chat thread stopChat inspectRun exportRun memory alertSelect alertFilter caseRun settingTab'.split(' ')
async function pulse(){
 if(view===12||view===11||polling||document.hidden||!me||!privateDesk()||!d||Date.now()-lastPoll<4200)return
 polling=true;lastPoll=Date.now()
 const before=JSON.stringify([desk.cases,desk.graph]),locations=JSON.stringify(desk.journeys)
 try{
  await syncDesk()
  if($('#modelChoice')){
   const el=$('#modelChoice')
   if($('.reviewPrivacy'))$('.reviewPrivacy').hidden=!catalog(desk.sources).length||modelChoice!==hostedModel
   const choices=catalog(desk.sources)
   if(el.value!==(choices.length?modelChoice:'')||el.options.length!==(choices.length||1)||
      choices.some(([id],i)=>el.options[i]?.value!==id))el.innerHTML=modelOptions()
   const send=$('#actionForm .send')
   if(send)send.disabled=requesting||!choices.length
   if($('#workerStatus'))$('#workerStatus').hidden=!!choices.length
  }
  if(view===5&&pending(activeThread)){
   const current=desk.runs.find(x=>x.id===activeThread.id)
   if(current&&!pending(current))await openChat(current.id)
  }
  if(view===3&&$('#liveAlerts')&&before!==JSON.stringify([desk.cases,desk.graph])&&!$('.caseDetail details[open]'))$('#liveAlerts').innerHTML=alertList()
  // The graph owns its live stream. Preserve its camera, filters and selection.
  if(view===2&&locations!==JSON.stringify(desk.journeys))draw()
  if(view===3&&$('#alertCount'))$('#alertCount').textContent=alertCount()
 }finally{polling=false}
}
setInterval(pulse,5000)

// Render only persisted records and streamed workflow events.
const usdEstimate=n=>'$'+Number(n).toFixed(6)
function progressUI(r){
 const o=r.output,stages=new Map()
 for(const e of r.events||[])if(e.node!=='workflow')stages.set(e.node,e)
 const steps=[...stages.values()].map(e=>{
  const d=e.detail||{},live=pending(r)&&!streamLost&&e.phase==='started'
  if(d.status==='skipped'||d.observations===0||(!live&&e.phase==='started'&&!pending(r)))return ''
  const state=[d.observations!=null?d.observations+' records':d.status||e.phase,d.elapsed_ms!=null?d.elapsed_ms+' ms':''].filter(Boolean).join(' · ')
  const role=e.node==='diagnosis'&&r.model===hostedModel?fmtAgent(r.agent==='judge'?'diagnosis':r.agent)+' analysis':e.node==='knowledge'?'Knowledge graph':fmtAgent(e.node)
  const title=e.node==='planner'?'Evidence selected':e.node==='correlation'?'Correlate signals':e.node==='reporter'?'Compile findings':role
  return '<li class="'+(live?'isReading':'')+'">'+icon(e.node==='knowledge'?'GitFork':e.node==='judge'?'Scale':'Activity',15)+'<div><b>'+esc(title)+'</b><small>'+esc(state)+' · '+esc(new Date(e.at).toLocaleTimeString())+'</small></div></li>'
 }).join('')
 const refs=new Set(safeAssessment(o)?o.ai.data.refs:[]),findings=new Set((o?.findings||[]).map(x=>x.ref))
 const rank=x=>refs.has(x.ref)?4:x.sql_code||Number(x.status)>=400||findings.has(x.ref)?3:x.signal==='code'?2:x.metric==='website.volume'?1:0
 const rows=[...(o?.evidence||[])].reverse().sort((a,b)=>rank(b)-rank(a))
 const records=rows.map(x=>{
  const line=[x.signal,x.observed_at?x.observed_at.slice(11,19)+' UTC':null,x.service,x.method,x.group,x.symbol||r.locations?.[x.id],x.level,x.event,x.metric,x.total,x.sql_code,x.status,x.result,x.stage,x.rule,x.line!=null?'line '+x.line:null,x.ms!=null?x.ms+' ms':null].filter(v=>v!=null&&v!=='').join(' · ')
  return '<div class="evidenceNote"><code>'+esc(line)+'</code>'+(x.trace_id&&!r.llm_failure?btn('evidence:'+x.trace_id,'Trace '+x.trace_id.slice(0,10),'GitFork','small'):'')+'</div>'
 }).join('')
 const calls=o?[o.specialist,o.ai,o.judge].map(x=>x?.receipt).filter(Boolean):[...stages.values()].map(x=>x.detail?.receipt).filter(Boolean)
 const sum=k=>calls.reduce((n,x)=>n+(x[k]||0),0)
 const receipt=calls.length?[calls.length+' model request'+(calls.length>1?'s':''),calls.every(x=>x.input_tokens!=null&&x.output_tokens!=null)?money(sum('input_tokens'))+' in · '+money(sum('output_tokens'))+' out':'Token receipt unavailable',calls.every(x=>x.estimated_usd!=null)?usdEstimate(sum('estimated_usd'))+' est.':''].filter(Boolean).join(' · '):''
 const label=pending(r)?streamLost?'Reconnecting':'Investigation in progress':'Investigation steps'
 return '<details class="agentNotebook" '+(pending(r)?'open':'')+'><summary>'+icon('BrainCircuit',17)+esc(label)+icon('ChevronDown',14)+'</summary><ol>'+steps+'</ol></details>'+
 (records?'<details class="noteEvidence"><summary>'+rows.length+' saved evidence records</summary>'+records+'</details>':'')+
 (receipt?'<div class="receiptLine">'+esc(receipt)+'</div>':'')
}

function recentRow(r){
 const duplicate=desk.runs.some(x=>x.id!==r.id&&(x.title||x.question)===(r.title||r.question)&&x.actor===r.actor)
 const sub=[r.project,duplicate?shortTime(r.created):''].filter(Boolean).join(' · ')
 return '<div class="chatRow"><button data-a="chat:'+r.id+'" title="'+esc(r.title||r.question)+'">'+icon(r.locked?'ChatLock':r.pinned?'ChatPin':'MessageSquare',16)+'<span>'+esc(r.title||r.question)+(sub?'<small>'+esc(sub)+'</small>':'')+'</span></button>'+ib('chatMenu:'+r.id,'ChatMore','Chat options')+'</div>'
}
function historyDrawer(archive=false){
 const rows=desk.runs.filter(r=>r.archived).map(recentRow).join('')
 modal(archive?'Archived chats':'Run history',archive?rows||'<p>No archived chats.</p>':historyPanel(),btn(archive?'history':'archived',archive?'Run history':'Archived chats','ChatArchive'))
}
function hideChatMenu(){$('.chatPopover')?.remove()}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.chatPopover,[data-a^="chatMenu:"]'))hideChatMenu()})
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideChatMenu()})
window.addEventListener('resize',hideChatMenu)
function chatMenu(id){
 const r=desk.runs.find(r=>r.id===id),anchor=$('[data-a="chatMenu:'+id+'"]')
 const same=$('.chatPopover')?.dataset.id===id
 hideChatMenu()
 if(!anchor||!r||same)return
 const el=document.createElement('div')
 el.dataset.id=id;el.className='chatPopover'
 const row=(op,name,ic,edit=false)=>r.locked&&!['unlock','share','copy'].includes(op)?'':btn((op==='copy'?'copyChat:':(edit?'editChat:':'library:')+op+':')+id,name,'Chat'+ic,op==='delete'?'danger':'')
 el.innerHTML=(r.pinned?row('unpin','Unpin','Unpin'):row('pin','Pin','Pin'))+row('rename','Rename','Edit',true)+row('share','Share','Share',true)+row('copy','Copy link','Link')+'<hr>'+
 (r.locked?row('unlock','Unlock','Unlock'):row('lock','Lock','Lock')+'<hr>'+(r.project?'<small>'+esc(r.project)+'</small>':'')+row('move','Move to project','Move',true)+(r.project?row('remove','Remove from project','Remove'):'')+'<hr>'+(r.archived?row('restore','Restore','Restore'):row('archive','Archive','Archive'))+row('delete','Delete','Trash',true))
 const rect=anchor.getBoundingClientRect()
 ;(anchor.closest('dialog')||document.body).append(el)
 el.style.left=Math.max(8,Math.min(rect.right-20,innerWidth-el.offsetWidth-10))+'px'
 el.style.top=Math.max(8,Math.min(rect.bottom,innerHeight-el.offsetHeight-10))+'px'
 el.querySelector('button')?.focus({preventScroll:true})
}
const chatLink=id=>location.origin+'/#chat='+id
async function copyChat(id){
 hideChatMenu()
 try{await navigator.clipboard.writeText(chatLink(id));notify('Workspace link copied')}catch{editChat('share:'+id)}
}
function editChat(v){
 hideChatMenu()
 const [op,id]=v.split(':'),r=desk.runs.find(r=>r.id===id)
 if(op==='share')return modal('Share chat','<p>This local link requires an existing account with access to the investigation on this computer.</p><input aria-label="Chat link" readonly value="'+esc(chatLink(id))+'">',btn('copyChat:'+id,'Copy link','ChatLink','primary'))
 const label=op==='delete'?'Delete chat':op==='rename'?'Rename chat':'Move to project'
 modal(label,op==='delete'?'<p>Remove this chat from your history? The investigation, audit record and evidence are retained.</p>':'<label>'+(op==='rename'?'Chat title':'Project name')+'<input maxlength="90" id="chatValue" value="'+esc(op==='rename'?(r.title||r.question):r.project||'')+'"></label>',btn('library:'+v,op==='delete'?'Delete':'Save','',op==='delete'?'danger':'primary'))
 $('#chatValue')?.select()
}
async function libraryAction(v){
 hideChatMenu()
 const [op,id]=v.split(':'),value=$('#chatValue')?.value.trim()
 await ops('investigations/'+id+'/library',{op,value})
 if($('#modal').open)close()
 await syncDesk()
 if(activeThread?.id===id&&['archive','delete'].includes(op))return actionClick('fresh','')
 actionShell()
 notify('Chat updated')
}


function usagePanel(u=desk.sources.companion?.groq){
 if(!u?.caps)return '<p>Groq usage unavailable.</p>'
 const day=u.days.find(x=>x.day===u.today)||{requests:0,input:0,output:0,metered:0,usd:0},p=u.provider||{}
 const tile=(label,n)=>'<div><small>'+esc(label)+'</small><strong>'+esc(n)+'</strong></div>'
 const meter=(label,n,max)=>'<label>'+label+'<span>'+money(n)+' / '+money(max)+'</span><progress value="'+n+'" max="'+max+'"></progress></label>'
 const local=desk.sources.companion?.usage
 return '<section class="usage"><h3>Groq · '+esc(u.today)+' UTC</h3><div class="usageRow">'+tile('Requests',day.requests)+tile('Input tokens',day.metered?money(day.input):'N/A')+tile('Output tokens',day.metered?money(day.output):'N/A')+tile('Est. API cost',day.metered?usdEstimate(day.usd):'N/A')+'</div>'+
 '<p>GPT OSS 20B · '+day.metered+' metered requests · '+(day.requests-day.metered)+' without receipts. Estimated at list prices before credits. Actual charges are available from Groq.</p>'+
 '<h3>Workspace limits</h3><div class="meters">'+meter('Requests / minute',u.rpm,u.caps.rpm)+meter('Tokens / minute',u.tpm,u.caps.tpm)+meter('Requests / day',day.requests,u.caps.rpd)+meter('Tokens / day',day.input+day.output,u.caps.tpd)+'</div>'+
 '<p>Last 60 seconds and UTC day. Admission checks include reserved tokens for unmetered requests.</p>'+
 (u.blocked_until?'<p>Rate limited until '+esc(exact(u.blocked_until*1000))+'</p>':'')+
 (p['x-ratelimit-limit-requests']?'<h3>Last Groq response</h3>'+timeline([['Daily requests left',p['x-ratelimit-remaining-requests']+' / '+p['x-ratelimit-limit-requests']],['Minute tokens left',p['x-ratelimit-remaining-tokens']+' / '+p['x-ratelimit-limit-tokens']]]):'')+
 (u.days.length?'<h3>Activity · last 7 days</h3>'+timeline(u.days.map(x=>[x.day,x.requests+' requests · '+(x.metered?money(x.input)+' in · '+money(x.output)+' out · ':'')+(x.metered?usdEstimate(x.usd)+' est.':'N/A')])):'')+
 (local?.calls!=null?'<p>Local model calls · '+esc(local.calls)+'</p>':'')+'</section>'
}
let usageLoading=false
async function updateUsage(){
 const dest=$('#usageLive')
 if(!dest||!dest.getClientRects().length||document.hidden||usageLoading)return
 usageLoading=true
 try{dest.innerHTML=usagePanel(await ops('usage'))}
 catch{dest.textContent='Usage unavailable. Reconnecting…'}
 finally{usageLoading=false}
}
setInterval(updateUsage,3000)

