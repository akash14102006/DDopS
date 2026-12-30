import {esc,date,label} from '../settings/ui.js'
import {catalog} from '../model-catalog.mjs'
const link=(path,title)=>'<a class="ws-link" href="/'+path+'">'+esc(title)+'</a>'
const item=(title,hint,action='')=>'<div class="ws-item"><div><strong>'+esc(title)+'</strong><small>'+esc(hint)+'</small></div>'+action+'</div>'
const empty=what=>'<p class="ws-empty">No '+esc(what)+' available.</p>'
const missing='<p class="ws-empty" role="status">Investigation service unavailable. '+link('connectors','Check connections')+'</p>'
export function workspacePage(index,{desk,me,roles,phase,nav,historyPanel,icon,actions}){
 const {sources:s,runs,cases}=desk
 const thread=r=>item(r.title||r.displayTitle||r.question||'Investigation',date(r.created)+' · '+phase(r.state),link(me.personalWorkspace?'reports?run='+r.id:'investigations/'+r.id,'Open'))
 const active=runs.filter(r=>!r.archived)
 const panel=(heading,body)=>'<section class="ws-list"><h2>'+esc(heading)+'</h2>'+body+'</section>'
 const list=(rows,render,noun)=>rows.map(render).join('')||empty(noun)
 const worker=s.companion
 let body=''
 switch(index){
  case 13:body=desk.runsAvailable?historyPanel():missing;break
  case 14:body=desk.runsAvailable?panel('Review & decisions',list(active.filter(r=>['complete','awaiting_review','approve','reject','send_back','evidence_only'].includes(r.state)),thread,'reports')):missing;break
  case 15:body=panel('Investigation specialists',Object.entries(roles).map(([id,[name,ic]])=>'<a class="ws-agent" href="/chat?agent='+encodeURIComponent(id)+'">'+icon(ic,20)+esc(name)+icon('ChevronRight',16)+'</a>').join(''));break
  case 16:body=desk.runsAvailable?['manual','auto'].map(kind=>panel(kind==='auto'?'Automatic detection':'User investigations',list(active.filter(r=>r.kind===kind),thread,'runs'))).join(''):missing;break
  case 17:body=desk.casesAvailable?panel('Retained incidents',list(cases,c=>item(c.operation,label(c.category)+' · '+c.count+' occurrences',actions('memory:'+c.id,'Open alert','ArrowUpRight')),'incidents')):missing;break
  case 18:{
   const limits=worker?.groq?.caps
   body=panel('Investigation policy',item('Remediation','Human approval required')+item('Telemetry','Read-only MCP'))+
    panel('Configured gateway limits',limits?Object.entries({rpm:'Requests per minute',rpd:'Requests per day',rp5h:'Requests per five hours',tpm:'Tokens per minute',tpd:'Tokens per day',tp5h:'Tokens per five hours',concurrency:'Concurrent requests',run_tokens:'Tokens per investigation'}).map(([key,name])=>item(name,limits[key]?.toLocaleString()??'Unavailable')).join(''):missing)
   break
  }
  case 19:body=panel('Investigation modes',list(catalog(s),([key,name])=>item(name,key==='evidence'?'No model request':me.personalWorkspace?'Personal investigation':'Configured on worker',link('chat?model='+encodeURIComponent(key),'Choose')),'worker capabilities'));break
  case 20:{
   const cards=[['Investigations',desk.runsAvailable?active.length:null,'investigations','FolderOpen'],...(me.personalWorkspace?[['Reports',active.length,'reports','FileText'],['Model usage',s.usage.windows[2].count,'usage','Activity']]:[['Awaiting review',desk.runsAvailable?active.filter(r=>r.state==='awaiting_review').length:null,'reports','FileText'],['Open alerts',desk.casesAvailable?desk.open:null,'alerts','Bell']])]
   body=(desk.runsAvailable||desk.casesAvailable?'<div class="ws-stats">'+cards.map(([name,value,path,ic])=>'<a href="/'+path+'">'+icon(ic,19)+name+'<strong>'+(Number.isFinite(value)?value:'Unavailable')+'</strong></a>').join('')+'</div>':'')+
    panel('Recent investigations',desk.runsAvailable?list(active.slice(0,6),thread,'investigations'):missing)+
    panel('Service status',me.personalWorkspace?item('Groq',s.ready?'Configured':'Unavailable',link('chat','Open agent')):item('Investigation worker',worker?.groq?'Health response received':'Unavailable',link('models','Models'))+item('Delivery tracking',s.feed||'No connected source',link('delivery-tracking','Deliveries')))
   break
  }
 }
 return '<section class="ws-page"><h1>'+esc(nav[index][0])+'</h1>'+body+'</section>'
}
