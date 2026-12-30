// One set of filters for the ledger, charts, inspector and exports.
const lm={tab:'Metrics',window:30,live:true,limits:false,filter:{},sort:'at',desc:true,offset:0,
 group:'model',hidden:new Set(),charts:[],seq:0}
const lmColumns={at:'Time · UTC',vendor:'Provider',model:'Model',alias:'Key alias',role:'Agent',run:'Investigation',http:'HTTP',status:'Outcome',ttft:'TTFT ms',latency:'Latency ms',prompt:'Input',completion:'Output',total:'Tokens',usd:'Est. USD',id:'Local ID',provider:'Provider ID',trace:'Trace ID',error:'Error code'}
const lmN=(v,u='')=>v==null?'N/A':Number(v).toLocaleString('en-US',{maximumFractionDigits:2})+u
const lmD=v=>v==null?'N/A':'$'+Number(v).toFixed(6)
const lmTime=t=>new Date(t*1000).toISOString().replace('T',' ').slice(0,19)
const lmOpt=(k,v,x)=>'<option value="'+esc(String(k))+'" '+(String(x)===String(k)?'selected':'')+'>'+esc(v)+'</option>'
const lmRange={30:'Last 30 minutes',60:'Last hour',180:'Last 3 hours',300:'Last 5 hours',360:'Last 6 hours',720:'Last 12 hours',1440:'Last 24 hours',4320:'Last 3 days',7200:'Last 5 days',10080:'Last 7 days',0:'Custom range'}
function lmTabs(){
 return (me.guest?['Metrics']:['Metrics','Activity','Cost','API logs']).map(x=>btn('llm:tab:'+x,x,'',x===lm.tab?'selected':'')).join('')
}
function surfaceTheme(){
 try{return localStorage.getItem('ddops-surface')==='dark'?'dark':'light'}catch{return 'light'}
}
function llmPage(){
 return '<section id="llmDesk" data-mode="'+surfaceTheme()+'"><div class="lmTop"><div class="lmNav">'+lmTabs()+'</div><span id="lmState" role="status">Loading…</span>'+btn('llm:refresh','Refresh','RefreshCw')+'<button type="button" id="lmMode"></button></div>'+
 '<div class="lmToolbar"><select aria-label="Time range" data-lm="window">'+[30,60,180,300,360,720,1440,4320,7200,10080,0].map(k=>lmOpt(k,lmRange[k],lm.window)).join('')+'</select>'+
 (me.guest?['model','role','http','vendor']:['model','alias','role','run','http','vendor']).map(k=>'<select aria-label="'+lmColumns[k]+'" data-lm="'+k+'">'+lmOpt('','All '+lmColumns[k].toLowerCase(),'')+'</select>').join('')+
 '<input '+(me.guest?'hidden ':'')+'type="search" data-lm="search" placeholder="Search requests" aria-label="Search requests" value="'+esc(lm.filter.search||'')+'">'+
 [['errors','Errors only'],['limits','Show limits'],['live','Live updates'],['daily','Daily']].map(([k,label])=>'<label><input type="checkbox" data-lm="'+k+'" '+((k==='errors'?lm.filter.errors:lm[k])?'checked':'')+'>'+label+'</label>').join('')+
 btn('llm:reset','Reset')+'</div><div id="lmPeriod"></div><div id="lmData"><p>Reading request ledger…</p></div></section>'
}
function lmPeriod(){
 const when=v=>new Date(v*1000).toISOString().slice(0,19)
 $('#lmPeriod').innerHTML=lm.window?'':'<label>From UTC <input type="datetime-local" step="1" data-lm="start" value="'+when(lm.start)+'"></label><label>To UTC <input type="datetime-local" step="1" data-lm="end" value="'+when(lm.end)+'"></label>'
}
function stopLlm(){
 lm.seq++;lm.feed?.close();lm.feed=null;clearInterval(lm.interval);clearTimeout(lm.search)
}
function mountLlm(){
 stopLlm()
 if(!lm.window&&!lm.start){lm.end=Date.now()/1000;lm.start=lm.end-3600}
 lmPeriod()
 const area=$('#llmDesk')
 const theme=$('#lmMode')
 const label=()=>theme.textContent=area.dataset.mode==='light'?'☾  Dark':'☀  Light'
 label()
 theme.onclick=()=>{
  area.dataset.mode=area.dataset.mode==='light'?'dark':'light'
  try{localStorage.setItem('ddops-surface',area.dataset.mode)}catch{}
  label()
  if(lm.data)lmRender()
 }
 area.onchange=e=>{
  const el=e.target,k=el.dataset.lm
  if(!k||k==='search')return
  const value=el.type==='checkbox'?el.checked:el.value
  if(k==='group'){lm.group=value;return lmRender()}
  if(k==='window'){
   lm.window=Number(value)
   if(!lm.window){lm.end=Math.floor(Date.now()/1000);lm.start=lm.end-3600}
   lmPeriod()
  }else if(k==='start'||k==='end'){lm[k]=Date.parse(value+'Z')/1000}
  else if(['live','limits','daily'].includes(k))lm[k]=value
  else lm.filter[k]=value
  lm.offset=0
  if(k==='live')mountLlm();else readLlm()
 }
 area.oninput=e=>{
  if(e.target.dataset.lm!=='search')return
  clearTimeout(lm.search);lm.filter.search=e.target.value.trim();lm.offset=0
  lm.search=setTimeout(readLlm,300)
 }
 area.onpointermove=lmHover
 area.onpointerleave=()=>$('#lmTip')?.remove()
 if(lm.live){
  const feed=lm.feed=new EventSource('/api/ops/llm/live')
  feed.onopen=()=>{if(lm.feed===feed&&$('#lmState')&&lm.data)$('#lmState').textContent='Live · '+new Date(lm.data.now*1000).toLocaleTimeString()}
  feed.onmessage=()=>{if(!document.hidden)readLlm()}
  feed.onerror=()=>{if($('#lmState'))$('#lmState').textContent='Stale · reconnecting'}
  lm.interval=setInterval(()=>{if(!document.hidden)readLlm()},15000)
 }
 readLlm()
}
function lmQuery(){
 const end=lm.window?Date.now()/1000:lm.end,start=lm.window?end-lm.window*60:lm.start
 if(!(start<end)||start>Date.now()/1000||end-start>366*86400)throw Error('Choose a valid range up to 366 days.')
 return {...lm.filter,start,end,daily:!!lm.daily,sort:lm.sort,desc:lm.desc,offset:lm.offset,size:15}
}
async function readLlm(){
 const n=++lm.seq
 if(!$('#lmData'))return
 try{
  const q=lmQuery(),d=await ops('llm',q)
  if(n!==lm.seq||!$('#lmData'))return
  lm.data=d
  for(const [k,list] of Object.entries(d.options)){
   const el=$('[data-lm="'+k+'"]')
   if(document.activeElement===el)continue
   const label={model:'All models',alias:'All key aliases',role:'All agents',http:'All HTTP codes',run:'All investigations',vendor:'All providers'}[k]
   el.innerHTML=lmOpt('',label,lm.filter[k])+[...new Set([...list,lm.filter[k]].filter(Boolean))].map(v=>lmOpt(v,k==='run'?v.slice(0,12):v,lm.filter[k])).join('')
  }
  $('#lmState').textContent=(lm.live?lm.feed?.readyState===1?'Live':'Updated':'Paused')+' · '+new Date(d.now*1000).toLocaleTimeString()
  lmRender()
 }catch(err){if(n===lm.seq&&$('#lmState')){
  $('#lmState').textContent=lm.data?'Stale · refresh failed':'Disconnected'
  $('#lmData').textContent=err.message
 }}
}
const lmKpis=items=>'<div class="lmKpis">'+items.map(([k,v,h])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong><small>'+esc(h||'')+'</small></div>').join('')+'</div>'
const lmColors=['#53e2b0','#64bafa','#b998ff','#ffbf67','#fd7a96','#6ddddd']
function lmChart(title,unit,series,cap,wide=false){
 const d=lm.data,idx=lm.charts.length
 const base=Math.floor(d.start/d.bins)*d.bins,last=Math.floor(d.end/d.bins)*d.bins
 const stride=Math.max(1,Math.ceil(((last-base)/d.bins+1)/300))
 const len=Math.floor((last-base)/d.bins/stride)+1
 const points=new Map()
 for(const row of d.series){
  const i=Math.floor((row.label-base)/d.bins/stride)
  if(!points.has(i))points.set(i,[])
  points.get(i).push(row)
 }
 const lines=series.map(([name,key,color],j)=>{
  const off=lm.hidden.has(title+name)
  const values=Array.from({length:len},(_,i)=>{
   const vals=(points.get(i)||[]).map(x=>key.startsWith('model.')?x.models?.[name]??0:key.startsWith('http')&&/^http\d/.test(key)?x.codes[key.slice(4)]??0:x[key]).filter(x=>x!=null)
   return vals.length?Math.max(...vals):null
  })
  const light=$('#llmDesk').dataset.mode==='light'
  const ink=({ok:'#087a5e',bad:'#c12a43',rateLimited:'#ab5700'})[key]||['#672ad1','#087a5e','#076dba','#b15e10'][j%4]
  return {name,key,color:light?ink:color||lmColors[j%lmColors.length],values,off}
 })
 const refs=[]
 if(lm.limits&&cap&&(!lm.filter.vendor||lm.filter.vendor==='Groq')){
  const key=cap+(lm.daily?'d':'m')
  refs.push(['Local '+key.toUpperCase(),d.caps[key]])
  const field=({rpd:'requests',tpm:'tokens'})[key]
  if(field&&d.provider['x-ratelimit-limit-'+field])refs.push(['Groq '+key.toUpperCase(),Number(d.provider['x-ratelimit-limit-'+field])])
 }
 lm.charts.push({lines,base,stride,len,title,refs,unit})
 const max=4*Math.ceil(Math.max(1,...lines.filter(l=>!l.off).flatMap(l=>l.values.filter(v=>v!=null)),...refs.map(r=>r[1]))/4)
 const width=wide&&innerWidth>710?1000:520,w=width-92,x=i=>60+(len===1?w/2:i*w/(len-1)),y=v=>162-136*v/max
 const stamp=i=>lmTime(base+i*stride*d.bins).slice(d.bins===86400?5:stride>=4?5:11,d.bins===86400?10:16)
 let svg='<rect x="60" y="26" width="'+w+'" height="136" fill="none" stroke="currentColor" stroke-width="1.4"/>'
 for(let i=0;i<5;i++){
  const v=max*i/4
  svg+='<path d="M60 '+y(v)+'h'+w+'" stroke="var(--stroke)"/><text x="50" y="'+(y(v)+4)+'" text-anchor="end">'+lmN(v)+'</text>'
 }
 for(const i of new Set([0,Math.round((len-1)/3),Math.round(2*(len-1)/3),len-1])){
  svg+='<text x="'+x(i)+'" y="186" text-anchor="'+(i===len-1?'end':i===0?'start':'middle')+'">'+stamp(i)+'</text>'
 }
 for(const [j,[name,value]] of refs.entries())svg+='<path d="M60 '+y(value)+'h'+w+'" stroke="'+(j?'#ffad67':'#fb657e')+'" stroke-dasharray="'+(j?'2 6':'6 4')+'"/>'
 let any=false
 for(const line of lines.filter(l=>!l.off)){
  let path='',dots=''
  const counts=line.key.startsWith('model.')||['n','bad','ok','rateLimited'].includes(line.key)||/^http\d/.test(line.key)
  line.values.forEach((v,i)=>{
   if(v==null&&!counts)return
   if(v!=null){
    any=true
    if(v!==0||!counts)dots+='<circle cx="'+x(i)+'" cy="'+y(v)+'" r="3.6" fill="'+line.color+'" stroke="#141722" data-point="'+i+'" data-key="'+line.key+'"/>'
   }
   path+=(i===0||!counts&&line.values[i-1]==null?'M':'L')+x(i)+','+y(v||0)
  })
  svg+='<path d="'+path+'" stroke="'+line.color+'" stroke-width="1.8" fill="none"/>'+dots
 }
 return '<article class="lmChart '+(wide?'wide':'')+'"><header><b>'+esc(title)+'</b><small>'+esc((stride>1?'Peak · ':'')+unit)+' · UTC</small></header><div class="lmPlot"><svg viewBox="0 0 '+width+' 202" data-chart="'+idx+'" role="img" aria-label="'+esc(title)+'">'+svg+'</svg>'+(!any?'<span>No measurements</span>':'')+'</div><footer>'+
 lines.map((l,j)=>'<button data-a="llm:legend:'+idx+':'+j+'" aria-pressed="'+!l.off+'" style="color:'+l.color+'">'+esc(l.name)+'</button>').join('')+
 refs.map(([k,v])=>'<small>'+k+' '+lmN(v)+'</small>').join('')+'</footer></article>'
}
function lmHover(e){
 const svg=e.target.closest('[data-chart]')
 $('#lmTip')?.remove()
 if(!svg)return
 const plot=lm.charts[+svg.dataset.chart],rect=svg.getBoundingClientRect(),w=svg.viewBox.baseVal.width
 const i=Math.max(0,Math.min(plot.len-1,Math.round(((e.clientX-rect.left)*w/rect.width-60)/(w-92)*(plot.len-1))))
 const tip=document.createElement('div')
 tip.id='lmTip'
 const values=plot.lines.filter(l=>!l.off).map(l=>'<div style="color:'+l.color+'">'+esc(l.name)+'<b>'+lmN(l.values[i])+'</b></div>').join('')
 const value=plot.lines.find(l=>['n','total'].includes(l.key))?.values[i]
 tip.innerHTML=lmTime(plot.base+i*plot.stride*lm.data.bins).slice(5,16)+' UTC'+values+plot.refs.map(([name,limit])=>'<div>'+name+'<b>'+lmN(value==null?null:value*100/limit,'%')+'</b></div>').join('')
 tip.style.left=Math.max(6,Math.min(innerWidth-236,e.clientX+12))+'px'
 tip.style.top=Math.max(6,Math.min(innerHeight-250,e.clientY-110))+'px'
 $('#llmDesk').append(tip)
}


function lmRender(){
 const d=lm.data,s=d.summary
 const u=d.usage,today=u?.days?.find(x=>x.day===u.today)
 const quota=workspaceCaps(u)
 lm.charts=[]
 $('.lmNav').innerHTML=lmTabs()
 $('#lmTip')?.remove()
 const old=$('.lmScroll')?.scrollLeft||0
 const heading='<p class="lmScope">DDopS workspace only · '+lmTime(d.start).slice(0,16)+' – '+lmTime(d.end).slice(0,16)+' UTC · '+s.unknown+' without token receipts</p>'+(lm.tab==='Activity'?quota:'')
 const common=lmKpis([['Requests',lmN(s.n)],['Successful',lmN(s.ok)],['Failed',lmN(s.bad)],['Rate limited',lmN(s.rateLimited)],['Tokens',lmN(s.total),'Reported'],['Est. cost',lmD(s.usd),'Metered Groq calls']])
 if(!s.n){$('#lmData').innerHTML=heading+'<div class="lmEmpty">No requests in this selection. '+btn('llm:reset','Clear filters')+'</div>';return}
 const scope=lm.daily?'day':'min'
 let content=''
 if(lm.tab==='Metrics'){
  const label=[...new Set(d.groups.model.map(x=>x.label))].join(' · ')
  content='<div class="lmGrid">'+
  lmChart('Requests','Calls / '+scope,[['All','n','#b998ff'],['Successful','ok','#53e2b0'],['Failed','bad','#ff7185'],['429','rateLimited','#ffbd62']],'rp',true)+
  lmChart('Tokens','Tokens / '+scope,[['Input','prompt'],['Output','completion'],['Total','total'],['Cached','cached']],'tp')+
  lmChart('Latency','ms',[['P50','p50'],['P95','p95'],['P99','p99'],['TTFT','ttft']])+'</div>'+
  '<p class="lmScope">'+esc(label)+(me.guest?' · Aggregate usage only.':' · Select a point to inspect requests.')+'</p>'
 }else if(lm.tab==='API logs'){
  content='<div class="lmActions"><b>Requests · '+s.n+'</b>'+btn('llm:csv','CSV','Download')+btn('llm:json','JSON','Download')+'</div><div class="lmScroll"><table><thead><tr>'+
   Object.entries(lmColumns).map(([k,name])=>'<th>'+btn('llm:sort:'+k,name+(k===lm.sort?lm.desc?' ↓':' ↑':''))+'</th>').join('')+'</tr></thead><tbody>'+
   d.logs.map(r=>'<tr data-a="llm:item:'+r.id+'" tabindex="0">'+Object.keys(lmColumns).map(k=>'<td class="'+(['status','http'].includes(k)?r.status==='sending'||r.http===429?'warn':r.failed?'fail':'good':'')+'">'+esc(lmCell(k,r))+'</td>').join('')+'</tr>').join('')+
   '</tbody></table></div><div class="lmActions">'+(lm.offset?btn('llm:prev','Previous'):'')+'<span>'+lmN(lm.offset+1)+'–'+lmN(lm.offset+d.logs.length)+' of '+s.n+'</span>'+(lm.offset+15<s.n?btn('llm:next','Next'):'')+'</div>'
 }else{
  const cost=lm.tab==='Cost'
  const fields=cost?['n','inputCost','outputCost','usd']:['n','ok','bad','prompt','completion','total','cached','unknown']
  const labels={n:'Requests',ok:'Successful',bad:'Failed',prompt:'Input',completion:'Output',cached:'Cached',total:'Tokens',unknown:'Unknown',inputCost:'Est. input',outputCost:'Est. output',usd:'Est. USD'}
  const groups={model:'Model',role:'Agent',run:'Investigation',alias:'Key alias',day:'Daily',week:'Weekly',month:'Monthly'}
  const budget=k=>d.budgets[k]==null?'No budget set':lmN(d.spent[k].usd==null||!d.budgets[k]?null:100*d.spent[k].usd/d.budgets[k],'%')+' of '+lmD(d.budgets[k])
  content=(cost?lmKpis([['Today · filtered',lmD(d.today.usd)],['Month · filtered',lmD(d.month.usd)],['Daily · workspace',lmD(d.spent.daily.usd),budget('daily')],['Month · workspace',lmD(d.spent.monthly.usd),budget('monthly')],['Provider billed','N/A','No invoice feed']]):lmKpis([['Input',lmN(s.prompt)],['Output',lmN(s.completion)],['Cached',lmN(s.cached)],['Mean tokens / investigation',lmN(s.avgRun),'Fully metered runs']]))+
  '<div class="lmActions"><b>Breakdown</b><select aria-label="Group by" data-lm="group">'+Object.entries(groups).map(([k,v])=>lmOpt(k,v,lm.group)).join('')+'</select></div><div class="lmScroll"><table><thead><tr><th>'+groups[lm.group]+'</th>'+fields.map(k=>'<th>'+labels[k]+'</th>').join('')+'</tr></thead><tbody>'+
  d.groups[lm.group].map(r=>'<tr><td>'+esc(r.label)+'</td>'+fields.map(k=>'<td>'+(/Cost|usd/.test(k)?lmD:lmN)(r[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+
  '<p class="lmScope">Calendar periods use UTC. Estimates cover reported tokens at recorded prices before credits. Missing receipts are excluded.</p>'
 }
 $('#lmData').innerHTML=heading+common+content
 if($('.lmScroll'))$('.lmScroll').scrollLeft=old
}
function lmCell(k,r){
 return k==='at'?lmTime(r.at):k==='usd'?lmD(r[k]):String(r[k]??'N/A')
}
async function llmClick([op,a,b]){
 if(op==='tab'){lm.tab=a;lm.offset=0}
 if(op==='refresh')return readLlm()
 if(op==='reset'){lm.window=1440;lm.offset=0;lm.filter={};lm.daily=false;lm.hidden.clear();return draw()}
 if(op==='sort'){lm.desc=lm.sort===a?!lm.desc:true;lm.sort=a;lm.offset=0}
 if(op==='legend'){
  const plot=lm.charts[a],key=plot.title+plot.lines[b].name
  if(lm.hidden.has(key))lm.hidden.delete(key);else lm.hidden.add(key)
  return lmRender()
 }
 if(op==='next'||op==='prev')lm.offset+=op==='next'?15:-15
 if(op==='csv'||op==='json'){
  const q={...lmQuery(),size:500,export:true}
  let all=[]
  for(let i=0;;i+=500){
   const part=await ops('llm',{...q,offset:i})
   all.push(...part.logs)
   if(!part.logs.length||all.length>=part.n)break
  }
  const cell=v=>'"'+String(v).replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"'
  const rows=[Object.values(lmColumns),...all.map(r=>Object.keys(lmColumns).map(k=>lmCell(k,r)))]
  return download('ddops-requests.'+op,op==='json'?JSON.stringify(all,null,2):rows.map(r=>r.map(cell).join(',')).join('\r\n'))
 }
 if(op==='item'){
  const x=await ops('llm',{id:a})
  const fields=Object.entries(lmColumns).map(([k,label])=>[label,lmCell(k,x)])
  fields.push(['Stage',x.role==='judge'?'Review':x.vendor==='Groq'?'Diagnosis':x.role],['Cached tokens',lmN(x.cached)],['Output tok/s',lmN(x.speed)])
  const detail=([k,v])=>'<details><summary>'+esc(k)+'</summary><pre>'+esc(v==null?'N/A':JSON.stringify(v,null,2))+'</pre></details>'
  const links=(x.run?btn('chat:'+x.run,'Investigation','MessageSquare'):'')+(x.failed&&x.vendor==='Groq'?btn('llm:investigate:'+a,'Investigate with AI','BrainCircuit','primary'):'')
  return modal('Request details','<section class="lmInspector">'+(x.failed?'<p>'+esc(x.message||'Provider message unavailable')+'</p>':'')+
    '<dl>'+fields.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('')+'</dl>'+
    [['OpenTelemetry span & events',x.otel],['Provider usage',x.metadata],['Rate limits',x.limits],['Prices per million',x.rates],['Evidence references',x.refs],['Related records',x.related]].map(detail).join('')+'</section>',links)
 }
 if(op==='investigate'){
  const result=await ops('llm/investigate',{id:a})
  close();await syncDesk();return openChat(result.run_id)
 }
 return readLlm()
}
document.addEventListener('click',e=>{
 const pt=e.target.closest('[data-point]')
 if(!pt||!pt.closest('#llmDesk'))return
 const plot=lm.charts[pt.closest('svg').dataset.chart],key=pt.dataset.key
 if(me.guest)return
 const start=plot.base+Number(pt.dataset.point)*plot.stride*lm.data.bins
 lm.window=0;lm.start=Math.max(start,lm.data.start);lm.end=Math.min(lm.data.end,start+plot.stride*lm.data.bins)
 if(/^http\d/.test(key))lm.filter.http=key.slice(4)
 if(key.startsWith('model.'))lm.filter.model=plot.lines.find(l=>l.key===key).name
 if(key==='bad')lm.filter.errors=true
 if(key==='rateLimited')lm.filter.http='429'
 lm.offset=0;lm.tab='API logs';draw()
})
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('#llmDesk tr[data-a]'))e.target.click()})


// A live tail is separate from each investigation's immutable evidence.
const websiteFeed={items:[],paused:false,errors:false,search:'',expanded:null}
function logArea(r){
 if(me.personalWorkspace)return personalLog()
 const open=websiteFeed.expanded??(!r||r.agent==='log')
 return '<section class="logArea"><details id="logFeed" '+(open?'open':'')+'><summary>'+icon('Activity',17)+'Website logs <small id="feedState" role="status">Connecting…</small></summary>'+
 '<div class="logTools"><input id="logSearch" type="search" aria-label="Filter website logs" placeholder="Filter by operation, status or trace" value="'+esc(websiteFeed.search)+'"><label><input id="logErrors" type="checkbox" '+(websiteFeed.errors?'checked':'')+'>Errors only</label><button type="button" id="logToggle"></button></div>'+
 '<div id="liveLogRows" role="region" aria-label="Recent application logs"></div><small>OpenTelemetry · current server · last 15 minutes · latest 100 logs</small></details>'+
 (desk.sources.hosted?'<p id="mcpTotals" class="runHint">Reading website counters…</p>':'')+
 '<div id="agentQuota"></div></section>'
}
function workspaceCaps(u){
 if(!u?.windows)return '<small>Usage unavailable</small>'
 const fmt=n=>Number(n).toLocaleString('en-US')
 const clock=t=>new Date(t*1000).toISOString().slice(11,19)+' UTC'
 const lines=[['five_hour','Rolling 5 hours'],['daily','Today · UTC']].map(([key,name])=>{
  const w=u.windows[key]
  const used=w.tokens+w.held,high=Math.max(used/w.token_cap,w.requests/w.request_cap)
  const release=key==='daily'?'Resets at 00:00 UTC':w.next_release?'Next release '+clock(w.next_release):'No active usage'
  return '<section class="quotaBand '+(high>=1?'exhausted':high>=.8?'near':'')+'"><header><b>'+name+'</b><small>'+release+'</small></header>'+
  [['Requests',w.requests,w.request_cap,w.remaining_requests],['Tokens',used,w.token_cap,w.remaining_tokens]].map(([title,n,cap,left])=>'<div><span>'+title+'</span><progress value="'+n+'" max="'+cap+'"></progress><span>'+fmt(n)+' / '+fmt(cap)+'</span><small>'+fmt(left)+' left</small></div>').join('')+
  (w.held?'<small>'+fmt(w.tokens)+' reported + '+fmt(w.held)+' reserved · '+w.unknown+' unmetered</small>':'')+'</section>'
 }).join('')
 return '<div class="quotaTitle">Groq limits <small>Workspace · '+fmt(u.rpm)+' / '+fmt(u.caps.rpm)+' requests per minute · '+fmt(u.tpm)+' / '+fmt(u.caps.tpm)+' reported tokens per minute</small></div><div class="quotaBands">'+lines+'</div>'+
 (u.blocked_until?'<small>Provider cooldown until '+clock(u.blocked_until)+'</small>':'')
}
function renderFeed(){
 const target=$('#liveLogRows')
 if(!target)return
 const query=websiteFeed.search.trim().toLowerCase()
 const rows=websiteFeed.items.filter(r=>(!websiteFeed.errors||r.status>=400||['ERROR','FATAL'].includes(r.level))&&
  [r.operation,r.method,r.level,r.status,r.event,r.trace_id,r.category,r.id].join(' ').toLowerCase().includes(query))
 const prior=target.scrollTop,top=target.firstElementChild?.dataset.seq
 target.innerHTML=rows.map(r=>{
  const bad=r.status>=400||r.level==='ERROR'
  const time=r.observed_at.slice(11,23)
  return '<button type="button" class="webLog '+(bad?'attention':'')+'" data-a="evidence:'+r.trace_id+'" data-seq="'+r.id+'" title="Open trace '+r.trace_id+'"><time datetime="'+esc(r.observed_at)+'">'+esc(time)+' UTC</time><b>'+esc(r.status??r.level)+'</b><span>'+esc([r.method,r.operation].filter(Boolean).join(' '))+'</span><small>'+esc(r.event)+'</small><code>'+esc(r.trace_id.slice(0,10))+' ›</code></button>'
 }).join('')||'<p>'+(websiteFeed.items.length?'No matching records.':websiteFeed.ready?'No website logs in this window.':'Waiting for logs…')+'</p>'
 if(prior>0&&top)target.scrollTop=prior+(target.querySelector('[data-seq="'+top+'"]')?.offsetTop-target.offsetTop||0)
}
function mountFeed(){
 const f=websiteFeed,area=$('#logFeed')
 clearInterval(f.timer)
 f.stream?.close();f.stream=null
 if(!area){f.items=[];f.ready=false;return}
 const state=$('#feedState'),toggle=$('#logToggle')
 const status=message=>{state.textContent=message}
 function connect(){
  f.stream?.close()
  clearTimeout(f.stale)
  toggle.textContent=f.paused?'Resume':'Pause'
  if(f.paused){status('Paused');return}
  if(!area.open||document.hidden){status('View recent activity');return}
  status('Connecting…')
  const stream=f.stream=new EventSource('/api/ops/investigations/logs')
  stream.onerror=()=>{if(f.stream===stream)status('Disconnected · reconnecting')}
  stream.onmessage=e=>{
   if(f.stream!==stream||!area.isConnected)return
   const msg=JSON.parse(e.data)
   f.ready=true
   if(msg.rows){f.items=msg.rows;renderFeed()}
   status('Live · '+f.items.length+' records')
   clearTimeout(f.stale)
   f.stale=setTimeout(()=>{if(area.isConnected&&stream===f.stream&&area.open&&!f.paused)status('Stale · awaiting updates')},12000)
  }
 }
 area.ontoggle=()=>{f.expanded=area.open;connect()}
 toggle.onclick=()=>{f.paused=!f.paused;connect()}
 $('#logSearch').oninput=e=>{f.search=e.target.value;renderFeed()}
 $('#logErrors').onchange=e=>{f.errors=e.target.checked;renderFeed()}
 async function refreshCaps(){
  const dest=$('#agentQuota')
  if(!dest||document.hidden||f.busy)return
  f.busy=true
  try{
   if(desk.sources.hosted){
    const counters=$('#mcpTotals')
    if(!counters)return
    const o=await api('observer/summary',undefined,AbortSignal.timeout(10000))
    const sample=o.volume?.observed_at
    counters.textContent='MCP · '+o.state+' · '+(o.volume?.total??'—')+' requests · '+(o.errors?.total??'—')+' errors this run'+(sample?' · '+new Date(sample).toISOString().slice(11,19)+' UTC':'')
   }else dest.innerHTML=workspaceCaps(await ops('usage'))
  }
  catch{
   const counters=$('#mcpTotals')
   if(counters)counters.textContent='MCP disconnected · retrying'
   else dest.textContent='Usage unavailable · retrying'
  }
  finally{f.busy=false}
 }
 f.refreshCaps=refreshCaps
 f.connect=connect
 renderFeed();connect();refreshCaps()
 f.timer=setInterval(refreshCaps,desk.sources.hosted?10000:5000)
}
document.addEventListener('visibilitychange',()=>{if($('#logFeed')){websiteFeed.connect?.();websiteFeed.refreshCaps?.()}})

