import {pages as extraPages,route,permitted,urlFor} from './workspace/routes.mjs'
import {workspacePage} from './workspace/pages.js'
import {enhanceShell} from './workspace/chrome.js'
import L from 'leaflet'
import Papa from 'papaparse'
import {feature} from 'topojson-client'
import atlas from 'world-atlas/countries-110m.json'
import {LayoutDashboard,Package,Truck,Layers,Box,MapPinned,MapPin,Clock,ArrowUpRight,Bell,TriangleAlert,ShieldCheck,CircleCheck,MessagesSquare,Network,Settings2,ListChecks,Plug,BookOpen,Activity,CircleHelp,ChevronDown,ChevronRight,Plus,Minus,X,Search,LocateFixed,Upload,Download,Mic,Paperclip,Send,Copy,Play,Pause,Radio,History,SlidersHorizontal,MoreHorizontal,FileText,Pencil,Trash2,RefreshCw,PanelLeft,Eye,PackageCheck,PackageOpen,Route,ScanLine,Globe2,Locate,Expand,Minimize,BrainCircuit,Bot,Check,Timer,Users,LockKeyhole,ClipboardCheck,UserRound,Palette,DatabaseZap,FileSpreadsheet,CalendarDays,AudioLines,ShieldAlert,KeyRound,Waypoints,Filter,Book,ChartNoAxesCombined,CheckCheck,SquareTerminal} from 'lucide'
const icons={LayoutDashboard,Package,Truck,Layers,Box,MapPinned,MapPin,Clock,ArrowUpRight,Bell,TriangleAlert,ShieldCheck,CircleCheck,MessagesSquare,Network,Settings2,ListChecks,Plug,BookOpen,Activity,CircleHelp,ChevronDown,ChevronRight,Plus,Minus,X,Search,LocateFixed,Upload,Download,Mic,Paperclip,Send,Copy,Play,Pause,Radio,History,SlidersHorizontal,MoreHorizontal,FileText,Pencil,Trash2,RefreshCw,PanelLeft,Eye,PackageCheck,PackageOpen,Route,ScanLine,Globe2,Locate,Expand,Minimize,BrainCircuit,Bot,Check,Timer,Users,LockKeyhole,ClipboardCheck,UserRound,Palette,DatabaseZap,FileSpreadsheet,CalendarDays,AudioLines,ShieldAlert,KeyRound,Waypoints,Filter,Book,ChartNoAxesCombined,CheckCheck,SquareTerminal}
const $=s=>document.querySelector(s),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon=(n,size=18)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" class="ico" aria-hidden="true">'+(icons[n]||icons.Box).map(([tag,at])=>'<'+tag+' '+Object.entries(at).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')+'</svg>'
const btn=(action,label,ic='',cl='',tip='')=>'<button type="button" class="'+cl+'" data-a="'+esc(action)+'" '+(tip?'aria-label="'+esc(tip)+'" title="'+esc(tip)+'"':'')+'>'+(ic?icon(ic):'')+esc(label)+'</button>'
const ib=(action,ic,tip)=>btn(action,'',ic,'ib',tip)
const tag=(s,color='gray')=>'<span class="tag '+color+'">'+esc(s)+'</span>'
const date=t=>t?new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',timeZoneName:'shortOffset',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'No updates'
const dt=t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16)
const money=n=>Number(n||0).toLocaleString('en-IN')
const statuses=['Scheduled','On the way','Delayed','Delivered','Exception','Other']
const late=p=>['Delayed','Exception'].includes(p.status)
const status=p=>tag(p.detail||p.status,late(p)?'orange':p.status==='Delivered'?'green':p.status==='On the way'?'blue':'gray')+(p.stale?' '+tag('Stale','orange'):'')+(!p.seen?' '+tag('Scan time unavailable'):(p.status!=='Delivered'&&Date.now()-p.seen>86400000?' '+tag('Scan over 24h old','orange'):''))
const exact=t=>t?new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'longOffset'}):'Unavailable'
const field=(label,id,value='',type='text',extra='')=>'<label>'+esc(label)+'<input id="'+id+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>'
const area=(label,id,value='',n=500)=>'<label>'+esc(label)+'<textarea id="'+id+'" maxlength="'+n+'">'+esc(value)+'</textarea></label>'
const choices=(id,values,current='',label='')=>'<label>'+esc(label)+'<select id="'+id+'">'+values.map(k=>'<option '+(k===current?'selected':'')+'>'+esc(k)+'</option>').join('')+'</select></label>'
const val=id=>$('#'+id)?.value?.trim()||''
const metric=(name,value,desc,ic,tone,action='')=>'<'+(action?'button type="button" data-a="'+action+'"':'div')+' class="metric"><div class="flex"><span>'+esc(name)+'</span><i class="tile '+tone+'">'+icon(ic,20)+'</i></div><strong>'+esc(value)+'</strong><small>'+esc(desc)+'</small></'+(action?'button':'div')+'>'
const blank=(title,message,ic='PackageOpen',actions='',artwork='')=>'<div class="blank">'+(artwork?scene(artwork):icon(ic,30))+'<strong>'+esc(title)+'</strong><p>'+esc(message)+'</p>'+actions+'</div>'
const actions=(...a)=>'<div class="actions">'+a.join('')+'</div>'
const detailBtn=()=>ib('raw','SquareTerminal','Technical details')
const sub=(title,note,act='')=>'<div class="sub"><div><h2>'+esc(title)+'</h2><p>'+esc(note)+'</p></div>'+act+'</div>'
const orb='<div class="orb"><i></i><i></i><i></i></div>'
const nav=[['Overview','LayoutDashboard'],['Deliveries','Package'],['Tracking map','MapPinned'],['Alerts','Bell'],['Tasks','ListChecks'],['Agent workspace','BrainCircuit'],['Skills & plugins','Layers'],['Connections','Plug'],['Settings','Settings2'],['Website telemetry','Activity'],['Admin','ShieldCheck'],['Knowledge graph','GitFork'],['LLM observability','ChartNoAxesColumn']]
nav.push(...extraPages)
let me,d,config,view=0,stream,seq,map,markers,points,terrain,labels,tiles,focus,filter='All deliveries',term='',busy=false,detailData,rawBack,timer,actionFile,openRun,skillType='skill',prefsTab='Models',last=0,zoomState=null,mapStyle='network',tts,activeGroup,autoId=0
const can=action=>me.actions.includes(action)
const shipButton=()=>btn('nav:7','FedEx connection','Plug','primary')
function fedBanner(){
 const f=d.fedex
 const title=({disabled:'FedEx disabled',unavailable:'Live FedEx connection unavailable',complete:'All authorized shipments delivered',stale:'FedEx updates incomplete or stale',synced:'FedEx tracking synchronized'})[f.state]
 const when=f.state==='disabled'?'Shipment tracking is off.':f.last?'Last successful sync · '+exact(f.last):'No successful synchronization yet'
 return '<section class="fednotice '+f.state+'" role="status">'+icon('Radio')+'<div><strong>'+title+'</strong><p>'+esc(when)+(f.stale?' · '+f.stale+' stale':'')+(f.unsynced?' · '+f.unsynced+' awaiting confirmation':'')+'</p></div>'+((d.issues.length&&view!==3)?btn('nav:3','API issues','Bell','small'):'')+'</section>'
}
function apiIssues(){
 return '<article class="rows">'+sub('FedEx API issues','A tracking error does not establish a delivery failure.')+(d.issues.map(x=>'<button class="line" data-a="issue:'+x.id+'"><i class="tile orange">'+icon('Activity')+'</i><div><strong>'+esc(x.operation==='oauth'?'Authorization':'Tracking')+' · '+esc(x.kind.replaceAll('_',' '))+'</strong><small>'+date(x.last)+' · '+x.occurrences+' occurrences · '+(x.unmetered?'Token use incomplete':x.reported+' reported tokens')+'</small></div><div class="spacer"></div>'+tag(x.verified?'Reviewed':'Inspect')+'</button>').join('')||'<p class="mutedfx">No API errors recorded.</p>')+'</article>'
}
function notify(s,artwork){
 clearTimeout(timer)
 const notice=$('#notice')
 notice.textContent=s
 if(artwork)notice.insertAdjacentHTML('afterbegin',scene(artwork))
 notice.hidden=false
 timer=setTimeout(()=>{notice.hidden=true;notice.replaceChildren()},4400)
}
async function api(path,body,signal){
 const response=await fetch('/api/'+path,body===undefined?{signal}:{method:'POST',headers:{'Content-Type':'application/json','X-DDOps':'console'},body:JSON.stringify(body)})
 const obj=await response.json().catch(()=>({error:'The server could not return this page.'}))
 if(response.status===401&&me&&(!path.startsWith('account/')||path==='account/me')&&(location.hostname==='127.0.0.1'||location.protocol==='https:')){
  stream?.close();liveEvents?.close()
  if(!window.signInPending){window.signInPending=true;location.reload()}
 }
 if(!response.ok){
  const err=Error(obj.error||'Please try again.')
  err.status=response.status
  if(path==='account/login'){
   const id=response.headers.get('X-Request-ID')
   if(/^[0-9a-f-]{36}$/.test(id||''))err.reference=id
  }
  throw err
 }
 if(response.status===202&&['account/forgot','account/resend','account/signup'].includes(path)){
  const id=response.headers.get('X-Request-ID')
  if(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id||''))obj.reference=id
 }
 return obj
}
const ops=(name,o)=>api('ops/'+name,o)
function modal(title,body,foot='',raw){
 const dialog=$('#modal')
 if(raw!==undefined){detailData=raw;rawBack=[title,body,foot,raw]}
 dialog.innerHTML='<div class="modalhead"><h2>'+esc(title)+'</h2>'+actions(raw!==undefined?detailBtn():'',ib('close','X','Close'))+'</div><div class="inside">'+body+'<p id="error" role="alert"></p></div>'+(foot?'<footer>'+foot+'</footer>':'')
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
const close=()=>$('#modal').close()
function download(name,text,type='text/plain'){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function shell(){
 if(privateDesk())return actionShell()
 const warnings=d.alerts.filter(x=>x.state==='In review').length+d.issues.filter(x=>!x.verified).length+(desk.open||0)
 $('#rail').innerHTML='<div class="logo"><svg viewBox="0 0 36 36" width="37" height="37"><path fill="#5635dc" d="M2 9 17 1l16 8-16 8zM2 12l13.5 7v16L2 27z"/><path fill="#8c78ff" d="m18.5 19 14-7v8l-14 7z"/><path fill="#ff783d" d="m18.5 30 14-7v5l-14 7z"/></svg>DDopS <b>AI</b></div>'+
 '<nav>'+nav.slice(0,can('manage')?11:9).map(([name,ic],i)=>(i===0?'<small>Operations</small>':i===5?'<small>DDopS Action</small>':i===8?'<hr>':'')+'<button data-a="nav:'+i+'" class="'+(i===view?'active':'')+'">'+icon(ic,19)+name+(i===3&&warnings?'<b>'+warnings+'</b>':'')+'</button>').join('')+'</nav>'+
 '<div class="railbottom">'+'<button class="who" data-a="account"><span>'+icon('UserRound')+'</span><div><strong>Delivery desk</strong><small>'+esc(me.role)+'</small></div>'+icon('ChevronRight',15)+'</button></div>'
 $('#bar').innerHTML=ib('menu','PanelLeft','Navigation')+'<div class="crumb">Operations <span>/</span> <strong>'+nav[view][0]+'</strong></div><div class="spacer"></div><span id="connection" class="connection">Connecting</span><div class="divider"></div>'+ib('refresh','RefreshCw','Refresh data')+ib('nav:3','Bell','View alerts')+btn('ask','Ask dispatch','AudioLines','asktop')
 connected()
}
function connected(){const el=$('#connection');if(el){el.classList.toggle('up',stream?.readyState===1);el.textContent=stream?.readyState===1?'Dashboard connected':'Reconnecting'}}
function title(name,desc,act=''){
 return '<div class="title"><div><h1>'+esc(name)+'</h1><p>'+esc(desc)+'</p></div>'+act+'</div>'
}
function stats(){
 const a=d.stats,left=a.total-a.delivered
 return '<div class="grid4">'+metric('Total deliveries',money(a.total),a.total?'Last confirmed statuses':'Awaiting FedEx data','Package','purple','filter:All deliveries')+
 metric('Delivered',money(a.delivered),a.total?(100*a.delivered/a.total).toFixed(1)+'% completed':'No completions yet','PackageCheck','green','filter:Delivered')+
 metric('Not delivered',money(left),money(a.moving)+' on the way','Truck','blue','filter:Outstanding')+
 metric('Needs attention',money(a.attention),'Carrier exceptions or delays','TriangleAlert','orange','filter:Exceptions')+'</div>'
}
function mapPanel(full=false){
 const empty=full&&!desk.partial&&!d.parcels.some(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon))&&!observedLocations().length
 const hint=empty?'<div class="noLocations">'+scene('tracking')+'<strong>No recorded locations</strong></div>':''
 return '<article class="mapcard '+(full?'full':'')+'"><div class="maphead"><h2>Delivery map</h2>'+tag((d.parcels.filter(x=>x.lat!==null).length+observedLocations().length)+' located','purple')+'<div class="spacer"></div>'+btn('layer',mapStyle==='network'?'Street view':'Network','Layers','small')+ib(full?'nav:0':'nav:2',full?'Minimize':'Expand',full?'Return to overview':'Expand map')+'</div><div class="canvas"><div id="map"></div>'+hint+'<div class="maptools">'+ib('zin','Plus','Zoom in')+ib('zout','Minus','Zoom out')+ib('fit','LocateFixed','Show all locations')+'</div></div><div class="legend"><span>Delivered</span><span>In transit</span><span>Exception</span><span>Scheduled</span></div></article>'
}
const places=[['Delhi',28.61,77.21],['Mumbai',19.076,72.87],['Chennai',13.08,80.27],['Kolkata',22.57,88.36],['Hyderabad',17.385,78.49],['Bengaluru',12.97,77.59],['Kochi',9.93,76.27],['Ahmedabad',23.02,72.57],['Nagpur',21.15,79.09],['Jaipur',26.91,75.78],['Lucknow',26.84,80.94],['Guwahati',26.14,91.73],['Dhaka',23.81,90.4],['Colombo',6.93,79.86],['Kathmandu',27.71,85.32],['Karachi',24.86,67],['Muscat',23.58,58.4],['Yangon',16.84,96.17],['Bangkok',13.75,100.5],['Dubai',25.2,55.27],['Pune',18.52,73.86],['Coimbatore',11.01,76.95],['Madurai',9.93,78.12],['Visakhapatnam',17.68,83.21],['Bhopal',23.26,77.41],['Indore',22.72,75.86],['Patna',25.59,85.14],['Surat',21.17,72.83],['Chandigarh',30.73,76.79]]
const countries=feature(atlas,atlas.objects.countries)
function observedLocations(){
 const latest=new Map()
 for(const x of desk.journeys)if(Number.isFinite(x.lat)&&Number.isFinite(x.lon)&&!latest.has(x.parcel_hash))latest.set(x.parcel_hash,x)
 return [...latest.values()]
}
function fit(){
 const pts=[...d.parcels.filter(p=>p.lat!==null),...observedLocations()].map(p=>[p.lat,p.lon])
 if(pts.length)map.fitBounds(pts,{padding:[60,44],maxZoom:mapStyle==='network'?7:15,animate:false})
 else map.setView([20.8,79.7],Math.log2(map.getSize().y/22)+.32,{animate:false})
}
function redraw(){
 if(!map)return
 markers.clearLayers();labels.clearLayers()
 for(const x of observedLocations()){
  L.circleMarker([x.lat,x.lon],{radius:8,color:'#fff',fillColor:'#37bca6',fillOpacity:1,weight:2}).addTo(markers)
   .bindTooltip(esc(x.service+' · '+x.stage+' · '+exact(x.observed_at))).on('click',()=>workAction('journey',x.parcel_hash))
 }
 const used=[],zoom=map.getZoom(),groups=[]
 const parcels=d.parcels.filter(p=>p.lat!==null)
 for(const p of parcels){
  const point=map.latLngToContainerPoint([p.lat,p.lon])
  let group=groups.find(g=>g.point.distanceTo(point)<39)
  if(!group){group={point,stops:[]};groups.push(group)}
  group.stops.push(p)
 }
 for(const g of groups){
  const ps=g.stops,p=ps[0],n=ps.length
  const color=ps.some(late)?'orange':ps.some(x=>x.status==='On the way')?'blue':ps.every(x=>x.status==='Delivered')?'green':'gray'
  const html='<span class="pin '+color+'">'+(n>1?n:icon(p.status==='Delivered'?'Check':'Truck',16))+'</span>'
  const pin=L.marker([p.lat,p.lon],{title:p.area+' · '+n+' deliveries',icon:L.divIcon({html,className:'location',iconSize:[32,32]})}).addTo(markers)
  pin.on('click',()=>{if(n===1)showParcel(p.reference);else showCluster(ps)})
  const mixed=new Set(ps.map(x=>x.area)).size
  const title=mixed>1?p.area+' +'+(mixed-1):p.area
  pin.bindTooltip(esc(title),{permanent:zoom<8&&groups.length<=15,direction:p.lon<76?'left':'right',offset:L.point(p.lon<76?-14:14,0),className:'areatag'})
  used.push(g.point.add(L.point(p.lon<76?-65:65,0)))
  used.push(g.point)
 }
 if(mapStyle==='network'){
  for(const [city,lat,lon] of places){
   const point=map.latLngToContainerPoint([lat,lon])
   if(zoom<3.6||used.some(x=>Math.abs(x.x-point.x)<(zoom>5?65:76)&&Math.abs(x.y-point.y)<23))continue
   used.push(point)
   L.marker([lat,lon],{interactive:false,keyboard:false,icon:L.divIcon({className:'place',html:'<span></span>'+city,iconAnchor:[4,8],iconSize:[85,18]})}).addTo(labels)
  }
 }
}
function initMap(){
 if(!$('#map'))return
 map=L.map('map',{zoomControl:false,attributionControl:false,preferCanvas:true,zoomSnap:.15,zoomDelta:1,minZoom:1.2,maxZoom:18,scrollWheelZoom:view===2,worldCopyJump:true,fadeAnimation:false})
 L.control.attribution({prefix:false}).addTo(map)
 terrain=L.geoJSON(countries,{interactive:false,style:f=>({fillColor:f.id==='356'?'#413d78':'#2a3157',fillOpacity:1,color:'#61678b',weight:.8}),attribution:'Natural Earth'}).addTo(map)
 labels=L.layerGroup().addTo(map);markers=L.layerGroup().addTo(map)
 if(observedLocations().length)mapStyle='network'
 if(mapStyle==='street'){
  tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map)
  let errors=0
  tiles.on('tileerror',()=>{if(++errors===4&&mapStyle==='street'){mapStyle='network';notify('Street tiles unavailable. Showing the local map.');draw()}})
 }
 if(zoomState)map.setView(...zoomState,{animate:false});else fit()
 if(focus&&view===2){
  const trail=focus.scans.filter(x=>x.lat!=null).map(x=>[x.lat,x.lon])
  if(trail.length>1)L.polyline(trail,{color:'#ffac57',weight:4,dashArray:'8 6'}).addTo(map)
 }
 map.on('moveend',redraw)
 redraw()
}
function showCluster(ps){
 activeGroup=ps
 modal(ps[0].area+' and nearby',table(ps),btn('zoomgroup','Zoom to deliveries','LocateFixed','primary'))
}
function promptBox(){
 return '<form id="askform"><textarea id="query" rows="2" maxlength="400" placeholder="Ask about errors, traces or delivery evidence…" aria-label="Request"></textarea><div class="flex"><input id="picture" type="file" accept="image/png,image/jpeg,image/webp" hidden>'+''+ib('speak','Mic','Speak request')+'<small id="filelabel"></small><div class="spacer"></div><button class="send" aria-label="Send request">'+icon('Send',17)+'</button></div></form>'
}
function assistantPanel(){
 const a=d.stats,msg=!a.total?desk.journeys.length?'First-party journeys are available in Deliveries.':'No shipment source connected. Ask about website requests or errors.':d.fedex.state==='stale'?'Some records are stale or unavailable. Review the last successful update before contacting dispatch.':a.attention?a.attention+' shipments have a carrier exception or delay.':'No carrier exception is flagged in the last confirmed records.'
 return '<article class="desk"><div class="flex">'+orb+'<div><h2>Dispatch assistant</h2><small>'+ (privateDesk()?'LangGraph · local evidence':'Local checks')+'</small></div></div><p>'+esc(msg)+'</p>' +'<div class="shortcuts">'+[['brief','Prepare a shift brief','ClipboardCheck'],['delay','Investigate delays','ScanLine'],['task','Create follow-up','ListChecks']].map(([id,t,ic])=>'<button data-a="quick:'+id+'">'+icon(ic)+t+'<span class="spacer"></span>'+icon('ChevronRight',16)+'</button>').join('')+'</div>'+promptBox()+'</article>'
}
function table(records,compact=false){
 if(!records.length)return blank('No deliveries to show',d.stats.total?'Change a filter or search for another delivery.':'No authorized shipment has synchronized yet.','PackageOpen',!d.stats.total&&can('create')?btn('nav:7','Check connection','Plug'):'',view===1&&!d.stats.total&&!desk.journeys.length&&!desk.partial&&!term&&filter==='All deliveries'?'courier':'')
 return '<div class="scroll"><table><thead><tr><th>Delivery</th><th>Area</th><th>Service</th><th>Status</th><th>Estimated delivery</th><th>Last scan</th><th></th></tr></thead><tbody>'+records.map(p=>'<tr data-a="parcel:'+esc(p.reference)+'"><td>'+btn('parcel:'+p.reference,'•••• '+p.suffix,'Package','ref')+'</td><td>'+esc(p.area||'—')+'</td><td>'+esc(p.route||'—')+'</td><td>'+status(p)+'</td><td>'+(p.due?date(p.due):'—')+'</td><td>'+(p.seen?date(p.seen):'—')+'</td><td>'+icon('ChevronRight',16)+'</td></tr>').join('')+'</tbody></table></div>'
}
function filtered(){return d.parcels.filter(p=>(filter==='All deliveries'||filter==='Exceptions'&&late(p)||filter==='Outstanding'&&p.status!=='Delivered'||p.status===filter)&&[p.area,p.reference,p.suffix,p.route].join(' ').toLowerCase().includes(term.toLowerCase()))}
function dashboard(){
 const a=d.stats
 return title('Delivery overview',a.last?'Last reported scan · '+exact(a.last):'Track deliveries, identify exceptions and coordinate follow-ups.',actions(shipButton()))+(can('manage')?'<section id="observations">'+observationPanel(false)+'</section>':'')+fedBanner()+stats()+
 '<div class="board">'+mapPanel()+assistantPanel()+'</div><article class="rows">'+sub('Recent deliveries',a.total>500?'Showing the most recent priority records.':'Exceptions appear first.',btn('nav:1','View all','ArrowUpRight','link'))+table(d.parcels.slice(0,6))+'</article>'+regionPanel()
}
function deliveries(){
 return title('Deliveries','Search by delivery reference, service or area.',actions(btn('export','Export','Download'),shipButton()))+fedBanner()+journeyList()+
 '<article class="rows"><div class="controls"><input type="search" placeholder="Search deliveries" aria-label="Search deliveries" id="search" value="'+esc(term)+'">'+choices('filter',['All deliveries','Outstanding','Exceptions',...statuses],filter)+'</div><div id="results">'+table(filtered())+'</div></article>'
}
const timeline=list=>'<div class="timeline">'+list.map(([name,text])=>'<div><b>'+esc(name)+'</b><p>'+esc(text)+'</p></div>').join('')+'</div>'
function alertsPage(){
 const warnings=d.alerts.filter(x=>x.state==='In review')
 return title('Alerts & diagnosis',warnings.length+' open collector investigations · '+'Monitoring and collector events',actions(can('create')?btn('alertfile','Import alert','Upload'):'',btn('quick:delay','Investigate delays','ScanLine','primary')))+
 incidentList()+apiIssues()+'<article class="rows">'+sub('Delivery disruptions','Select an alert to review the supporting evidence.')+(d.alerts.map(x=>'<button class="line" data-a="alert:'+x.id+'"><i class="tile '+(x.state==='In review'?'orange':'green')+'">'+icon('TriangleAlert')+'</i><div><strong>'+esc(x.title)+'</strong><small>'+date(x.opened)+' · '+x.affected+' affected in sample</small></div><div class="spacer"></div>'+tag(x.state,x.state==='In review'?'orange':'green')+icon('ChevronRight')+'</button>').join('')||blank('No technical alerts','Incoming monitoring events will appear here. A lack of alerts does not confirm service health.','Radio',btn('nav:7','View connections','Plug')))+'</article>'+
 '<article class="rows">'+sub('Delivery exceptions','Delays or exceptions explicitly reported by FedEx')+table(d.parcels.filter(late))+'</article>'
}
function tasksPage(){
 return title('Dispatch tasks','Follow up on delays and assign the next action.',can('create')?btn('task','New task','Plus','primary'):'')+
 incidentList()+'<div class="kanban">'+['Open','In progress','Done'].map((x,i)=>{const tasks=d.tasks.filter(t=>t.state===x);return '<article><h2>'+x+' '+tag(tasks.length,['orange','blue','green'][i])+'</h2>'+ (tasks.map(t=>'<button class="work" data-a="task:'+t.id+'"><strong>'+esc(t.title)+'</strong><small>'+esc(t.owner)+' · '+date(t.created)+'</small>'+(t.run?tag('Agent follow-up','purple'):'')+'</button>').join('')||blank('No tasks here','', 'ListChecks'))+'</article>'}).join('')+'</div>'
}
const runLine=r=>'<button class="line" data-a="run:'+r.id+'"><i class="tile '+(r.blocked?'orange':'purple')+'">'+icon(r.blocked?'ShieldAlert':'Waypoints')+'</i><div><strong>'+esc(r.question)+'</strong><small>'+date(r.at)+' · '+r.elapsed+' ms · '+(r.models.length?esc(r.models.join(' · ')):r.cached?'Cached':'Local workflow')+'</small></div><span class="spacer"></span>'+icon('ChevronRight')+'</button>'
function agentPage(){
 return title('Agent workspace','Read observed evidence, inspect model receipts and review proposed checks.',btn('nav:8','Model settings','Settings2'))+
 hero()+'<div class="board">'+(privateDesk()?historyPanel():'<article class="rows">'+sub('Investigations','Select a run to see its decisions, evidence and timing.')+(d.runs.map(runLine).join('')||blank('Ready for a request','Ask for a shift brief or review the current security settings.','BrainCircuit'))+'</article>')+assistantPanel()+'</div>'+
 '<article class="rows">'+sub('Available skills','Run an approved workflow or customize its instructions.',btn('nav:6','Manage skills','Layers'))+config.lib.filter(t=>t.enabled&&t.kind==='skill').map(t=>'<button class="line" data-a="execute:'+t.id+'">'+icon('Play')+'<div><strong>'+esc(t.name)+'</strong><small>'+esc(t.text)+'</small></div></button>').join('')+'</article>'
}
const libTypes={skill:'Skills',plugin:'Plugins',knowledge:'Knowledge',connector:'Connectors'}
function libraryPage(){
 const list=config.lib.filter(x=>x.kind===skillType)
 return title('Skills & plugins','Build reusable dispatch workflows and reference material.',can('manage')?btn('edit','Create entry','Plus','primary'):'')+
 '<div class="tabs">'+Object.entries(libTypes).map(([k,n])=>btn('kind:'+k,n,'',skillType===k?'active':'')).join('')+'</div><div class="library">'+list.map(t=>'<article><div class="flex"><i class="tile purple">'+icon(t.kind==='knowledge'?'BookOpen':'Layers')+'</i><span class="spacer"></span>'+tag(t.enabled?'Enabled':'Disabled',t.enabled?'green':'gray')+'</div><h2>'+esc(t.name)+'</h2><p>'+esc(t.text.slice(0,230))+'</p>'+actions(t.kind!=='knowledge'&&t.enabled&&can('create')?btn('execute:'+t.id,'Run','Play','small'):'',can('manage')?ib('edit:'+t.id,'Pencil','Edit entry')+ib('delete:'+t.id,'Trash2','Remove entry'):'')+'</article>').join('')+'</div>'+(!list.length?blank('No '+libTypes[skillType].toLowerCase()+' yet','Create an entry to add it to the workspace.','Layers'):'')
}
let observation={state:'Connecting',traces:[]},reading=false
function carrierSwitch(){
 const f=d.fedex,on=f.enabled||f.checking
 return title('Admin','Manage authorized integrations for this workspace.')+
 '<article class="rows">'+sub('Integrations','Only signed-in administrators can change production access.')+
 '<div class="line"><i class="tile purple">'+icon('Package')+'</i><div><strong>FedEx</strong><small>Basic Integrated Visibility · Production</small></div><div class="spacer"></div>'+
 tag(f.checking?'Verifying':f.enabled?'Enabled':f.requires?'Requires credentials':'Disabled',f.enabled?'green':'gray')+
 '<button class="carrier-switch" role="switch" aria-label="FedEx" aria-checked="'+on+'" data-a="fedtoggle"></button></div></article>'+
 '<article class="padded">'+sub('Shipment tracking',f.enabled?'Checks stop when all authorized shipments are delivered.':'Polling is off. Enabling requires server permission, production credentials and authorized tracking numbers.')+
 '<p>Each server restart turns tracking off. Disabling cancels active requests and clears cached access tokens.</p>'+btn('nav:7','View connections','Plug')+'</article>'
}
function observerBadge(){
 const o=observation
 return tag(o.state,o.state==='Observed'?'green':o.state==='Stale'?'orange':'gray')
}
function totals(o){
 return [o.volume?.total??'—',o.errors?.total??'—']
}
function investigationPanel(a){
 if(!a)return ''
 const list=a.incidents||[]
 const model=a.neural===undefined?'Awaiting a request':a.neural?'MiniLM · local':'Rules only · model unavailable'
 const status=a.at?exact(a.at)+' · '+model+' · '+a.tokens+' tokens in last scan':model
 return '<article class="rows">'+sub('Incident investigations',status,actions(tag(a.status,a.status==='Completed'?'green':'orange'),a.latest?btn('report:'+a.latest.id,'Latest analysis','Activity','small'):''))+
 '<p>'+esc((a.steps||[]).join(' · '))+'</p>'+
 '<p>Scans every 15 seconds. Up to 30 anomalous spans in 15 minutes. '+(a.saturated?'Sample limit reached. ':'')+'Delivery polling '+esc(a.delivery||'unavailable')+'.</p>'+
 (list.length?'<div class="scroll"><table><thead><tr><th>Detected</th><th>Operation</th><th>Assessment</th><th>Decision</th><th>Report</th></tr></thead><tbody>'+
 list.map(r=>'<tr><td>'+esc(exact(r.at))+'</td><td>'+esc(r.operation)+'</td><td>'+esc(r.verdict)+'</td><td>'+tag(r.state,r.state==='Pending'?'orange':'gray')+'</td><td>'+btn('report:'+r.id,'Review','ArrowUpRight','link')+'</td></tr>').join('')+'</tbody></table></div>':
 '<p>No stored incidents.</p>')+'</article>'
}
function propagation(spans){
 if(!spans.length)return '<p>No connected spans available.</p>'
 const nodes=new Map(spans.map(x=>[x.span_id,x]))
 return timeline(spans.slice().reverse().map(x=>{
  const parent=nodes.get(x.parent_id)
  return [(parent?parent.operation+' → ':x.parent_id?'Missing parent → ':'')+x.operation,
   [x.result,x.category==='none'?'':x.category,x.status,x.ms+' ms',x.span_id].filter(Boolean).join(' · ')]
 }))
}
function showReport(id){
 const a=observation.agents,r=a.incidents.find(x=>x.id===id)||[a.latest].find(x=>x?.id===id)
 if(!r)return notify('Refresh to reload this investigation.')
 const pending=r.state==='Pending'
 modal('Investigation report',
  tag(r.verdict,pending?'orange':'gray')+'<p>'+esc(exact(r.at))+' · '+esc(r.state)+(r.actor?' by '+esc(r.actor)+' · '+esc(exact(r.decided)):'')+'</p>'+
  '<div class="answer"><h3>'+esc(r.hypothesis)+'</h3><p>'+esc(r.check)+'</p></div>'+
  '<p>'+esc(r.neural?'Local MiniLM ranking':'Rule-based assessment')+' · '+r.tokens+' tokens'+(r.cached?' · cached':'')+'</p>'+
  '<p>'+r.matched+' matching '+(r.matched===1?'log':'logs')+' · '+r.failed+' failed '+(r.failed===1?'span':'spans')+'. '+(r.missing?'Expected evidence is missing. ':'')+(r.truncated?'Evidence limit reached. ':'')+(r.failed?'The underlying cause may require further checks.':'')+'</p>'+
  (r.latency?'<p>Median '+r.latency.typical+' ms across '+r.latency.samples+' comparable requests. Alert threshold '+r.latency.threshold.toFixed(1)+' ms.</p>':'')+
  (r.trace?'<code>'+esc(r.trace)+'</code>':'')+
  (r.expectedSince?'<p>Last observation or run · '+esc(String(r.expectedSince))+'</p>':'')+
  (r.sql.length?'<h3>SQL errors</h3>'+timeline(r.sql.map(x=>[x.operation,'SQLite code '+(x.code??'unavailable')+' · '+x.span])):'')+
  '<h3>Code locations to inspect</h3>'+(r.files.length?scene('code-review'):'')+r.files.map(x=>'<p><code>'+esc(x)+'</code></p>').join('')+
  '<h3>Failure propagation map</h3><p>Arrows show parent and child calls. They do not prove causation.</p>'+propagation(r.spans)+
  '<h3>Logs and counters</h3>'+evidenceRows([...r.logs,...r.metrics])+
  (pending?'<p>Approval records your assessment only. No task or automated remediation is triggered.</p>':''),
  pending?actions(btn('decision:'+id+':Rejected','Reject'),btn('decision:'+id+':False alarm','False alarm'),btn('decision:'+id+':Approved','Approve assessment','Check','primary')):'')
}
function observationPanel(full){
 const o=observation,r=o.traces[0],when=r?exact(r.observed_at):'No observation',status=r?r.status||'Aborted':'—'
 const [count,errors]=totals(o)
 if(!full)return '<article class="rows webstrip">'+sub('Website telemetry',r?o.service+' · '+when+' · HTTP '+status+' · '+r.ms+' ms · '+errors+(errors===1?' error this run':' errors this run'):'Local OpenTelemetry · Read-only MCP',actions(observerBadge(),btn('nav:9',o.agents?.incidents?.some(x=>x.state==='Pending')?'Review incidents':'View traces','Activity','small')))+'</article>'
 const snapshot=o.volume?exact(o.volume.observed_at):'Awaiting first export'
 return '<article class="rows">'+sub('DDopS website',(o.service||'Local observer')+' · Last request · '+when,observerBadge())+'</article>'+
 '<div class="grid4">'+metric('Requests',count,'Current run','Activity','purple')+metric('Errors',errors,'4xx, 5xx and aborted','TriangleAlert','orange','reconcile')+
 metric('Last status',status,r?.operation||'No data','Radio','blue')+metric('Last duration',r?r.ms+' ms':'—','Completed request','Timer','green')+'</div>'+
 (o.coverage?.length?'<p>Unavailable signals · '+esc(o.coverage.join(', '))+'</p>':'')+investigationPanel(o.agents)+
 '<article class="rows">'+sub('Recent requests','Latest counters · '+snapshot+' · Select a trace to see its logs.',btn('investigate','Review errors','Search','small'))+traceTable(o.traces)+'</article>'+
 '<article class="rows">'+sub('External services','Outbound calls are excluded from website totals.')+traceTable(o.external||[])+'</article>'+
 '<article class="rows">'+sub('Background work','Worker and agent spans')+traceTable(o.workers||[])+'</article>'+
 '<p>Local monitor activity is stored separately. Counters cover this server run. Request samples cover the last hour.</p>'
}
function traceTable(rows){
 if(!rows.length)return '<p class="mutedfx">No data</p>'
 return '<div class="scroll"><table><thead><tr><th>Observed</th><th>Operation</th><th>Status</th><th>Duration</th><th>Trace</th></tr></thead><tbody>'+
 rows.map(r=>'<tr><td>'+esc(exact(r.observed_at))+'</td><td>'+esc([r.method,r.operation].filter(Boolean).join(' '))+'</td><td>'+tag(r.status||r.result,r.category==='none'?'green':'orange')+'</td><td>'+esc(r.ms)+' ms</td><td>'+btn('evidence:'+r.trace_id,r.trace_id.slice(0,12),'ArrowUpRight','link')+'</td></tr>').join('')+'</tbody></table></div>'
}
function evidenceRows(rows){
 return rows.map(r=>'<div class="evidence-row"><strong>'+esc('#'+r.id+' · '+r.signal+' · '+(r.event||r.metric||r.operation))+'</strong><small>'+esc(r.observed_at)+'</small><p>'+esc([r.operation,r.status??r.result,r.category,r.ms!=null?r.ms+' ms':null,r.total!=null?'Count '+r.total:null].filter(x=>x!=null).join(' · '))+'</p>'+
 (r.span_id?'<code>Span '+esc(r.span_id)+'</code>':'')+'</div>').join('')
}
async function reviewErrors(){
 const {findings,metrics}=await api('observer/investigate')
 const body=sub('Recent metrics',metrics.length+' of 5 readings in the last 15 minutes')+evidenceRows(metrics)+
 sub('Anomalous operations','Up to five spans grouped by operation, result and category. A status alone cannot establish a cause.')+
 (findings.map(x=>'<h3>'+esc(x.confidence)+' · '+esc(x.occurrences)+' in sample</h3><code>'+esc(x.span.trace_id)+'</code>'+evidenceRows([x.span,...x.logs])+'<p>Missing evidence · '+esc(x.missing.join(', '))+'</p>').join('')||'<p>No anomalies observed in this window.</p>')+
 '<p>Review the linked evidence before approving any change. No action has been taken.</p>'
 modal('Website investigation',body)
}
function webView(){
 return title('Website telemetry','OpenTelemetry · Local read-only MCP',btn('observe','Refresh','RefreshCw'))+'<section id="observations">'+observationPanel(true)+'</section>'
}
async function observe(){
 if(reading||!can('manage')||!$('#observations'))return
 reading=true
 try{observation=await api('observer/summary',undefined,AbortSignal.timeout(12000))}
 catch(e){observation=e.status===429?{...observation,state:'Rate limited'}:{state:'Disconnected',traces:[]}}
 finally{reading=false}
 const target=$('#observations')
 if(target)target.innerHTML=observationPanel(view===9)
}

function connections(){
 return title('Connections','Read-only integrations and shipment updates.',can('manage')?btn('newconnector','Add connector','Plus','primary'):'')+
 sourcePanel()+(!privateDesk()?'<div class="setupArt">'+scene('connections')+'</div>':'')+fedBanner()+'<article class="padded">'+sub('FedEx tracking','Production · Track by Tracking Number',can('manage')?btn('nav:10','Admin integrations','SlidersHorizontal'):'')+'<p>'+esc(!d.fedex.enabled?'Disabled':d.fedex.configured?'Automatic checks are enabled for authorized shipments. Completed shipments are excluded.':d.fedex.invalid?'Check the server configuration.':'Missing backend settings · '+d.fedex.missing.join(', '))+'</p>'+(d.fedex.scope?'<p>Workspace scope · <code>'+esc(d.fedex.scope)+'</code></p>':'')+'<p>Most recent attempt · '+esc(exact(d.fedex.attempt))+'</p></article>'+
 '<article class="padded">'+sub('Monitoring collector',config.collector?'A key has been issued. Check the last received event below.':'No collector key has been issued.',actions(can('manage')?btn('key',config.collector?'Rotate key':'Issue key','KeyRound')+(config.collector?btn('revoke','Revoke'):''):'',ib('connectorinfo','SquareTerminal','Integration details')))+
 '<p>Last reported scan · '+date(d.stats.last)+'</p></article><article class="rows">'+sub('Tool providers','Server configuration is checked separately from tool execution.')+
 config.connectors.map(x=>'<button class="line" data-a="provider:'+esc(x.name)+'"><i class="tile gray">'+icon('Plug')+'</i><strong>'+esc(x.name)+'</strong><div class="spacer"></div>'+tag(x.configured?'Configured':'Not connected',x.configured?'purple':'gray')+icon('ChevronRight')+'</button>').join('')+'</article>'
}
const protection={input:['Input checks','Screen suspicious formatting and excessive repetition.'],output:['Output checks','Reject unsupported numbers and unsafe model responses.'],topic:['Topic and content','Filter common unrelated topics.'],privacy:['Data and security','Block likely credentials and personal details. Redaction stays active.'],behaviour:['Behaviour and tasks','Stop restricted action requests. Read-only permissions always apply.'],injection:['Jailbreak detection','Screen common instruction overrides and prompt extraction attempts.']}
const reduction={short:['Compact context','Use fewer excerpts and shorter conversation history.'],graph:['Graph retrieval','Prioritize services connected to the current investigation.'],hyde:['Hypothetical search','Use a small model to expand search terms when knowledge exists.'],cache:['Response and retrieval cache','Reuse scoped responses and sparse search vectors until expiry.'],semantic:['Similar requests','Allow closely matched normalized requests in the same context.']}
function prefs(){
 const {metrics:m,settings:p}=config
 const toggle=options=>Object.entries(options).map(([k,[title,note]])=>'<label class="line setting"><div><strong>'+title+'</strong><small>'+note+'</small></div><span class="spacer"></span><input type="checkbox" data-setting="'+k+'" '+(p[k]?'checked':'')+' '+(!can('manage')?'disabled':'')+'></label>').join('')
 const values=options=>'<div class="fields">'+Object.entries(options).map(([k,label])=>field(label,'set-'+k,p[k],typeof p[k]==='number'?'number':'text',can('manage')?'':'disabled')).join('')+'</div>'
 return title('Settings','Local inference receipts and legacy workflow preferences.')+sourcePanel()+
 '<div class="grid4">'+metric('Legacy runs',m.n,'Earlier dispatch workflows','Activity','purple')+metric('Mean response',m.n?Math.round(m.ms)+' ms':'—','End-to-end workflow','Timer','blue')+metric('Review accuracy',m.rated?Math.round(100*m.correct/m.rated)+'%':'Unrated',m.rated+' human ratings','ClipboardCheck','green')+metric('Legacy tokens',m.tokens?money(m.tokens):'Unknown','Excludes LangGraph receipts','ChartNoAxesCombined','orange')+'</div>'+
 '<div class="tabs">'+['Models','Guardrails','Context & cost','Monitoring'].map(n=>btn('pref:'+n,n,'',prefsTab===n?'active':'')).join('')+'</div><article class="padded">'+
 (prefsTab==='Models'?sub('Model routing',config.models?'Only unknown FedEx API issues can use the configured local small model.':'These settings apply to legacy workflows. Select the investigation model in Agent workspace. Check receipts in Usage.',tag(config.models?'Configured':'Local mode','purple'))+values({simple:'Small model · summaries',reason:'Reasoning · diagnosis',math:'Mathematical analysis',vision:'Image understanding'})+'<p>Dispatch checks run locally. Only the small model is eligible for unresolved API issues. Other model routes are inactive in this edition.</p>'+metricsPanel():
 prefsTab==='Guardrails'?sub('Request protections','Adjust screening policies. Authorization and fixed tool permissions cannot be switched off.')+toggle(protection):
 prefsTab==='Context & cost'?sub('Context and token budgets','Estimated reduction · '+money(m.reduced)+' tokens from trimmed context. Actual use depends on the model.')+toggle(reduction)+values({tpm:'Token budget per minute',rpm:'Requests per minute',ttl:'Cache lifetime in seconds'}):
 sub('Activity log','Most recent changes in this workspace.')+timeline(config.log.map(x=>[x.action,date(x.at)+' · '+x.subject]))+sub('Model and workflow performance','Durations include retrieval, tools and model calls.')+config.recent.map(runLine).join(''))+
 (can('manage')&&prefsTab!=='Monitoring'?btn('saveprefs','Save settings','Check','primary'):'')+'</article>'
}
function draw(){
 document.body.classList.toggle('actionApp',!!privateDesk())
 document.body.classList.toggle('chat',!!privateDesk()&&view===5)
 if(map){zoomState=[map.getCenter(),map.getZoom()];map.remove();map=null}
 shell()
 document.title=nav[view][0]+' · DDopS AI'
 $('#main').innerHTML=view>=13?workspacePage(view,{desk,me,roles:rolesUI,phase:formatPhase,nav,historyPanel,icon,actions:btn}):[dashboard,deliveries,()=>title('Tracking map','Last reported coordinates. Location is never estimated.',actions(shipButton())) +fedBanner()+mapPanel(true)+regionPanel(),privateDesk()?alertPage:alertsPage,tasksPage,privateDesk()?actionPage:agentPage,libraryPage,connections,privateDesk()?actionSettings:prefs,webView,carrierSwitch,memoryPage,llmPage][view]()
 if(view===12)mountLlm();else stopLlm()
 mountFeed()
 if(view===0||view===9)observe()
 initMap()
}
async function refresh(){
 if(view===12&&d&&me.role==='admin'){draw();return}
 if(view===9&&d){draw();return}
 const n=++last
 let [next,conf]=await Promise.all([ops('overview'),ops('settings'),syncDesk()])
 if(n!==last)return
 d=next;config=conf
 if(!$('#main').children.length||!document.querySelector('#main input:focus,#main textarea:focus')&&!val('query')&&!actionFile&&!document.querySelector('#main .attachMenu:not([hidden])'))draw()
 else if($('#results'))$('#results').innerHTML=table(filtered())
}
function listen(){
 stream?.close();seq=null
 stream=new EventSource('/api/ops/events')
 stream.onopen=connected
 stream.onerror=()=>{if(stream.readyState===EventSource.CLOSED&&me)api('me').catch(()=>{});connected();document.querySelectorAll('.fednotice strong').forEach(x=>x.textContent='Dashboard disconnected · last known data') }
 stream.onmessage=e=>{if((seq!==e.data||document.querySelector('.fednotice strong')?.textContent.startsWith('Dashboard disconnected'))&&!busy&&view!==8&&view!==9&&view!==12&&d)refresh().catch(err=>notify(err.message));seq=e.data}
}
async function goto(i){
 if(!permitted(me,i))return
 if(i!==5){activeThread=null;sessionStorage.removeItem('ddops-thread')}
 const path=urlFor(i,skillType,activeThread?.id)
 if(location.pathname!==path)history.pushState(null,'',path)
 if(privateDesk()){
  chatStream?.close();chatVersion++
  if(i===5&&activeThread&&pending(activeThread))return openChat(activeThread.id)
 }
 if(i!==2)focus=null;actionFile=null;view=i;document.body.classList.remove('open');$('#main').replaceChildren();window.scrollTo(0,0)
 await refresh()
}
function reconstruct(events){
 const ordered=events.filter(x=>Number.isFinite(x.seen)).sort((a,b)=>a.seen-b.seen)
 const unknown=events.filter(x=>!Number.isFinite(x.seen))
 if(!events.length)return '<p>No scan evidence available. The delivery outcome is unknown.</p>'
 const render=(x,i)=>{
  const elapsed=i?Math.round((x.seen-ordered[i-1].seen)/60000):null
  return [x.status||'Scan',[x.seen?exact(x.seen):x.stamp||'Time unavailable',x.area,x.note,elapsed===null?'':elapsed+' min since previous scan'].filter(Boolean).join(' · ')]
 }
 return '<p>Oldest confirmed scan first. Gaps measure elapsed time between scans.</p>'+timeline(ordered.map(render))+
  (unknown.length?'<h3>Unplaced events</h3>'+timeline(unknown.map(x=>render(x,0))):'')
}
async function showParcel(ref){
 const p=d.parcels.find(x=>x.reference===ref)
 if(!p)return
 const events=await ops('timeline?ref='+encodeURIComponent(ref))
 modal('FedEx •••• '+p.suffix+' · '+p.reference,(p.status==='Delivered'&&p.deliveredAt&&!p.stale?scene('handoff'):'')+'<div class="flex">'+status(p)+'<b>'+esc(p.area||'Location unavailable')+'</b></div><p>'+esc(p.route||'')+'</p><p>Last successful sync · '+exact(p.synced)+'</p><p>Estimated delivery · '+exact(p.due)+'</p>'+(p.deliveredAt?'<p>Delivered · '+exact(p.deliveredAt)+'</p>':'')+'<h3>Delivery event reconstruction</h3>'+reconstruct(events),'',events)
}
function job(t){
 modal(t?'Update task':'Create task',area('Next action','tasktitle',t?.title||'',170)+field('Owner','owner',t?.owner||'Dispatch')+choices('taskstate',['Open','In progress','Done'],t?.state,'Progress'),btn('savetask:'+(t?.id||''),'Save task','Check','primary'))
}
function showRun(r){
 modal(r.blocked?'Request stopped':'Dispatch assessment','<div class="flex">'+tag(r.cached?'Cache hit':r.models.length?r.models.join(' · '):'Local workflow','purple')+'<small>'+r.elapsed+' ms · '+r.tokens+' reported tokens</small></div><div class="answer">'+r.points.map(x=>'<p>'+esc(x)+'</p>').join('')+'</div>'+(r.fallback?'<p>Model or tool unavailable, over budget or rejected. Review the underlying evidence.</p>':'')+
 (r.sources?.length?'<h3>Sources</h3><p>'+esc(r.sources.join(' · '))+'</p>':'')+'<h3>Workflow</h3>'+timeline(r.steps.map(x=>[x.name,x.result]))+(r.rating!==undefined?tag(r.rating?'Marked accurate':'Marked inaccurate'):''),
 actions(r.incident?btn('alert:'+r.incident,'View alert','Bell'):'',r.task?btn('gotasks','View task','ListChecks'):'',!r.blocked&&can('review')?btn('rate:0:'+r.id,'Inaccurate')+btn('rate:1:'+r.id,'Accurate','Check','primary'):''),r)
}
async function execute(question,skill,image){
 if(privateDesk()&&!image&&(!skill||config.lib.find(x=>x.id===skill)?.kind==='skill')){
  focusAgent='auto';activeThread=null;selectedFiles=[]
  return submitAction(question)
 }
 if(!privateDesk()&&!skill)throw Error('A private investigation session is required.')
 if(busy)return
 busy=true
 modal('Investigating','<div class="loading">'+orb+'<p>Checking the request, recent scans and available evidence…</p></div>')
 try{
  const r=await ops('run',{question,skill,image})
  actionFile=null;if($('#query'))$('#query').value=''
  if($('#modal').open)showRun(r)
  await refresh()
 }finally{busy=false}
}
async function showAlert(id){
 const x=await api('cases/'+id),a=x.analysis
 const report=[x.title,date(x.opened),x.state,a.summary,a.next,...a.gaps,...a.checks.map(k=>k.name+' · '+k.detail),...(x.history||[]).map(h=>h.action+' · '+h.note)].join('\n\n')
 window.currentReport=report
 modal(x.title,tag(x.state,x.state==='In review'?'orange':'green')+(x.recovered?'<p>Practice tracking restored at '+date(x.recovered)+'. The evidence below describes the original alert.</p>':'')+'<p>'+date(x.opened)+'</p><div class="answer"><h3>'+esc(a.dispatchTitle||a.family)+'</h3><p>'+esc(a.summary)+'</p></div><h3>Dispatch response</h3><p>'+esc(a.next)+'</p>'+eventPanel(x)+'<h3>Checks</h3>'+timeline(a.checks.map(y=>[y.name,y.detail]))+'<h3>What remains uncertain</h3>'+a.gaps.map(g=>'<p>'+esc(g)+'</p>').join('')+(x.history?timeline(x.history.map(h=>[h.action,h.note])):''),
 actions(btn('report','Download report','Download'),can('review')?btn('review:'+id,'Review','Check','primary'):''),x)
}
function editLib(x){
 const type=x?.kind||skillType
 const choose=type==='connector'
 modal(x?'Edit entry':'Create '+type,field('Name','libname',x?.name)+area(type==='knowledge'?'Reference material':'Instructions','libtext',x?.text,3000)+(type==='knowledge'?'':choices('libaction',choose?['tool']:['brief','diagnose','task','security','search','math','tool'],x?.action,'Workflow'))+
 '<div id="toolfields" '+(choose||x?.action==='tool'?'':'hidden')+'>'+choices('libprovider',config.connectors.map(c=>c.name),x?.provider,'Provider')+field('Approved tool alias','libtool',x?.tool)+'</div><label class="line setting">Enabled<input id="libon" type="checkbox" '+(x?.enabled===false?'':'checked')+'></label>',
 btn('savelib:'+type+':'+(x?.id||''),'Save entry','Check','primary'))
}
async function act(a){
 const [key,...rest]=a.split(':'),v=rest.join(':')
 if(me?.personalWorkspace&&key!=='exitWorkspace')return personalClick(key,v)
 const p=d.parcels.find(x=>x.reference===v)
 if(key==='exitWorkspace'){
  const response=await fetch('/api/logout',{method:'POST'})
  if(!response.ok)throw Error('Sign out failed. Retry.')
  return leave()
 }
 if(key==='llm'&&me.role==='admin')return llmClick(rest)
 const finish=async (msg,artwork)=>{close();notify(msg,artwork);await refresh()}
 if(['caseState','saveState','reconcile','analyze','refreshDesk','journey','diagnostic','abortRun','retryRun','vote'].includes(key))return workAction(key,v)
 if(key==='report')return showReport(v)
 if(key==='decision'){
  await api('observer/decision',{id:rest[0],state:rest[1]})
  close();notify(rest[1]==='Approved'?'Advisory approval recorded':'Decision recorded')
  return observe()
 }
 if(key==='observe')return observe()
 if(key==='investigate')return reviewErrors()
 if(key==='evidence'){
  const {rows}=await (view!==9&&privateDesk()&&!desk.sources.hosted?ops('incidents/'+v):api('observer/trace/'+v))
  return modal('Trace evidence','<code>'+esc(v)+'</code>'+btn('analyze:'+v,'Investigate trace','Activity','small')+(rows.length?propagation(rows.filter(x=>x.signal==='trace'))+evidenceRows(rows):'<p>No data</p>'))
 }
 if(key==='fedtoggle'){
  if(d.fedex.enabled||d.fedex.checking){await ops('fedex',{enabled:false});return finish('FedEx disabled')}
  return modal('Enable FedEx tracking?', '<p>This verifies production access using the authorized tracking list. If verification succeeds, scheduled checks begin.</p>',actions(btn('close','Cancel'),btn('enablefx','Verify and enable','Check','primary')))
 }
 if(key==='enablefx'){
  try{await ops('fedex',{enabled:true});return finish('FedEx enabled')}
  catch(e){await refresh();throw e}
 }
 if(privateDesk()&&actionKeys.includes(key))return actionClick(key,v)
 if(key==='nav'){if(+v===12&&(!privateDesk()||me.role!=='admin'))return;if(+v===11?!privateDesk():[9,10].includes(+v)&&!can('manage'))return;if(+v===1){term='';filter='All deliveries'}return goto(+v)}
 if(key==='menu')document.body.classList.toggle('open')
 if(key==='close')close()
 if(key==='account'&&me.account)return accountRoute()
 if(key==='account')modal('Delivery desk',sub('Account',me.role+' · '+(me.local?'Self-hosted workspace':'Private workspace')),me.local?btn('logout','Sign out'):'')
 if(key==='logout'){sessionStorage.removeItem('ddops-thread');await fetch('/api/logout',{method:'POST'});location.reload()}
 if(key==='refresh'){await refresh();draw();notify('Updates checked')}
 if(key==='raw')modal('Technical details','<pre>'+esc(JSON.stringify(detailData,null,2))+'</pre>',btn('back','Back to summary'))
 if(key==='back')modal(...rawBack)
 if(key==='issue'){
  const x=d.issues.find(x=>x.id===v)
  if(!x)return
  modal('FedEx API issue',tag(x.kind.replaceAll('_',' '),'orange')+'<p>'+esc(x.code||'')+'</p><p>'+esc(x.advice)+'</p>'+(x.suggestion?'<h3>Unverified suggestion</h3><p>'+esc(x.suggestion)+'</p>':'')+'<p>First seen · '+exact(x.first)+'</p><p>Most recent · '+exact(x.last)+'</p><p>'+x.occurrences+' occurrences · '+x.reported+' reported AI tokens'+(x.unmetered?' · usage incomplete':'')+'</p>'+(can('review')?area('Verified resolution','fxAdvice',x.verified?x.advice:'',300):''),can('review')?btn('resolve:'+x.id,'Save verified resolution','Check','primary'):'',x)
 }
 if(key==='resolve'){await ops('resolve',{id:v,advice:val('fxAdvice')});return finish('Verified resolution saved')}
 if(key==='filter'){filter=v;term='';return goto(1)}
 if(key==='layer'){
  if(observedLocations().length)return notify('Observed locations use the offline map.')
  if(mapStyle==='network')return modal('Open the street map','<p>Your browser will request map tiles for the visible area from OpenStreetMap. Shipment references stay in this workspace.</p>',btn('street','Show street map','MapPinned','primary'))
  mapStyle='network';draw()
 }
 if(key==='street'){close();mapStyle='street';draw()}
 if(key==='zin')map.zoomIn()
 if(key==='zout')map.zoomOut()
 if(key==='fit')fit()
 if(key==='zoomgroup'){close();map.fitBounds(activeGroup.map(p=>[p.lat,p.lon]),{padding:[45,45],maxZoom:15})}
 if(key==='parcel')return showParcel(v)
 if(key==='locate'){focus={ref:v,scans:detailData};close();await goto(2);const trail=focus.scans.filter(x=>x.lat!=null).map(x=>[x.lat,x.lon]);map.fitBounds(trail,{padding:[60,60],maxZoom:mapStyle==='street'?15:9});notify(p.area+' · '+date(p.seen))}
 if(key==='region'){term=v;filter='All deliveries';return goto(1)}
 if(key==='export')download('Delivery_report.csv',Papa.unparse(filtered().map(p=>({reference:p.reference,area:p.area,route:p.route,status:p.status,due:p.due?new Date(p.due).toISOString():'',seen:p.seen?new Date(p.seen).toISOString():'',synced:new Date(p.synced).toISOString(),stale:p.stale,latitude:p.lat,longitude:p.lon,note:p.note})),{escapeFormulae:true}),'text/csv')
 if(key==='ask'){await goto(5);$('#query').focus();$('#query').scrollIntoView({block:'center'})}
 if(key==='attach'){
  if(!config.models)throw Error('Connect an image model in Settings before uploading.')
  $('#picture').click()
 }
 if(key==='speak'){
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
  if(!Speech)throw Error('Speech recognition is unavailable in this browser.')
  const mic=new Speech();mic.lang='en-IN'
  mic.onresult=e=>{if($('#query'))$('#query').value=e.results[0][0].transcript}
  mic.onerror=()=>notify('Could not transcribe. Check microphone permission.')
  mic.start();notify('Listening… Review the transcript before sending.')
 }
 if(key==='quick')return v==='task'?job():execute(v==='delay'?'Why are deliveries delayed?':'Prepare a shift brief')
 if(key==='run')showRun([...d.runs,...config.recent].find(r=>r.id===v))
 if(key==='rate'){await ops('rate',{id:rest[1],rating:+rest[0]});return finish('Review saved')}
 if(key==='gotasks'){close();return goto(4)}
 if(key==='task')job(d.tasks.find(x=>x.id===v))
 if(key==='savetask'){await ops('task',{id:v,title:val('tasktitle'),owner:val('owner'),state:val('taskstate')});return finish('Task saved','saved')}
 if(key==='alert')return showAlert(v)
 if(key==='alertfile')modal('Import monitoring evidence','<p>Choose a redacted alert exported by your monitoring collector. Personal data and secrets must be removed before import.</p><input type="file" id="evidence" accept=".json">',btn('loadalert','Investigate alert','ScanLine','primary'))
 if(key==='loadalert'){
  const f=$('#evidence').files[0];if(!f||f.size>96000)throw Error('Select a file up to 96 kB in the operations workspace.')
  let obj;try{obj=JSON.parse(await f.text())}catch{throw Error('The collector file could not be read.')}
  const file=$('#evidence')
  const indicator=document.createElement('ddops-motion')
  indicator.setAttribute('name','importing')
  file.after(indicator)
  file.setAttribute('aria-busy','true')
  try{await api('cases',obj)}
  finally{indicator.remove();file.removeAttribute('aria-busy')}
  if(file.isConnected&&$('#modal').open)return finish('Alert investigated')
  await refresh()
 }
 if(['caseState','saveState','reconcile','analyze','refreshDesk','journey','diagnostic','abortRun','retryRun','vote'].includes(key))return workAction(key,v)
 if(key==='report')download('Investigation.txt',window.currentReport)
 if(key==='review')modal('Review alert',choices('decision',detailData.state==='In review'?['Approved','Dismissed']:['In review'],'','Decision')+area('Reason','reason'),btn('record','Save decision','Check','primary'))
 if(key==='record'){await api('cases/'+detailData.id+'/review',{version:detailData.version,state:val('decision'),note:val('reason')});return finish('Decision recorded')}
 if(key==='pref'){prefsTab=v;draw()}
 if(key==='saveprefs'){
  const data={}
  document.querySelectorAll('[data-setting]').forEach(e=>data[e.dataset.setting]=e.checked)
  document.querySelectorAll('[id^=set-]').forEach(e=>data[e.id.slice(4)]=e.type==='number'?Number(e.value):e.value)
  await ops('settings',data);return finish('Settings saved')
 }
 if(key==='kind'&&Object.hasOwn(libTypes,v)){skillType=v;return goto(6)}
 if(key==='edit')editLib(config.lib.find(x=>x.id===v))
 if(key==='savelib'){
  await ops('library',{id:rest[1],kind:rest[0],name:val('libname'),action:val('libaction')||'search',text:val('libtext'),enabled:$('#libon').checked,provider:val('libprovider'),tool:val('libtool')})
  return finish('Library updated')
 }
 if(key==='delete')modal('Remove entry?','<p>This removes the entry from available workflows.</p>',btn('remove:'+v,'Remove','Trash2','primary'))
 if(key==='remove'){await ops('library',{id:v,remove:true});return finish('Entry removed')}
 if(key==='execute'){
  const skill=config.lib.find(t=>t.id===v)
  if(skill.action==='task')return job({id:"",title:skill.name,owner:'Dispatch',state:'Open'})
  return execute(skill.name,v)
 }
 if(key==='newconnector'){skillType='connector';await goto(6);editLib()}
 if(key==='provider')modal(v,'<p>Bind a read-only tool on your server, then add a connector using the approved alias. Credentials stay outside the dashboard. Only pre-approved arguments can be sent.</p>',can('manage')?btn('newconnector','Add connector','Plus','primary'):'')
 if(key==='connectorinfo')modal('Technical integration','<pre>'+esc(location.origin)+'/api/ops/metrics\n'+esc(location.origin)+'/api/ingest\n'+esc(location.origin)+'/mcp\n\nX-DDOps-Key · collector only\nPrivate hosting also requires platform service access.</pre>')
 if(key==='key'||key==='revoke')modal('Collector access','<p>The current key will stop working immediately. Keep any new credential in a secret manager.</p>',btn('applykey:'+(key==='key'?'issue':'revoke'),'Confirm','','primary'))
 if(key==='applykey'){
  const r=await api('key',{action:v});await refresh()
  if(r.key)modal('Save this key securely','<p>Shown only once.</p><pre>'+esc(r.key)+'</pre>');else return finish('Access revoked')
 }
}
function error(e){if($('#modal').open&&$('#error'))$('#error').textContent=e.message;else notify(e.message)}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-a]');if(!el)return
 if(el.tagName==='BUTTON')el.disabled=true
 try{await act(el.dataset.a)}catch(err){error(err)}finally{el.disabled=false}
})
document.addEventListener('input',e=>{if(e.target.id==='search'){term=e.target.value;$('#results').innerHTML=table(filtered())}})
document.addEventListener('change',async e=>{
 if(e.target.id==='filter'){filter=e.target.value;$('#results').innerHTML=table(filtered())}
 if(e.target.id==='libaction')$('#toolfields').hidden=e.target.value!=='tool'
 if(e.target.id==='picture'){
  try{const f=e.target.files[0];if(!f)return;if(f.size>8000000)throw Error('Choose an image under 8 MB.')
   const img=await createImageBitmap(f),ratio=Math.min(1,1000/Math.max(img.width,img.height)),canvas=document.createElement('canvas')
   canvas.width=img.width*ratio;canvas.height=img.height*ratio
   canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);img.close()
   const data=canvas.toDataURL('image/jpeg',.65)
   if(data.length>88000)throw Error('Crop the image to the area you need.')
   actionFile=data;$('#filelabel').textContent='Image ready'
  }catch(e){error(e)}
 }
})
document.addEventListener('submit',async e=>{e.preventDefault();if(e.target.id==='askform'){try{if(!val('query'))throw Error('Enter your request first.');await execute(val('query'),undefined,actionFile)}catch(err){error(err)}}})
async function locked(){
 try{await accountPage('login')}catch{$('#main').textContent='Account service unavailable. Reload to retry.'}
}
import {juryWorkspace} from './jury-workspace.js'
async function start(){
 const link=/^#(reset|verify|email|setup)=([\w-]{43})$/.exec(location.hash)
 if(link){history.replaceState(null,'','/');return accountPage(link[1],link[2])}
 const denied=/^#google-error(?:=([a-f0-9-]{36}))?$/.exec(location.hash)
 if(denied){sessionStorage.removeItem('ddops-return');history.replaceState(null,'','/');return accountPage('login','',denied[1]||true)}
 if(['#account','#legal'].includes(location.hash))return accountPage(location.hash.slice(1))
 me=await api('me')
 const destination=sessionStorage.getItem('ddops-return')
 sessionStorage.removeItem('ddops-return')
 if(location.pathname==='/'&&destination&&/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)?$/.test(destination))return location.replace(destination)
 if(me.personalWorkspace)return accountPage(/^\/(?:settings(?:\/|$)|access\/?$)/.test(location.pathname)?'account':'personal')
 if(location.pathname.startsWith('/settings')||location.pathname.startsWith('/admin/'))return accountPage('account')
 if(me.role==='jury'){history.replaceState(null,'','/dashboard');return juryWorkspace({api,icon,esc})}
 const current=route(me,location.pathname)
 view=current.index;skillType=current.kind
 const query=new URLSearchParams(location.search)
 const agent=query.get('agent')
 if(view===5&&Object.hasOwn(rolesUI,agent))focusAgent=agent
 if(privateDesk()&&localStorage.getItem('ddops-fold')==='1')document.body.classList.add('narrow')
 window.addEventListener('popstate',()=>location.reload())
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
 const initial=urlFor(view,skillType,current.thread)
 if(!location.hash)history.replaceState(null,'',initial)
 const signedAt=Number(sessionStorage.getItem('ddops-verified'))
 sessionStorage.removeItem('ddops-verified')
 listen();await refresh()
 if(signedAt&&Date.now()-signedAt<30000)notify('Signed in','verified')
 const deep=/^#chat=([a-f0-9]{32})$/.exec(location.hash)
 const saved=deep?.[1]||current.thread
 if(view===5&&query.has('model')&&catalog(desk.sources).some(([id])=>id===query.get('model'))){
  modelChoice=query.get('model')
  draw()
 }
 if(saved&&privateDesk()){
  if(deep)history.replaceState(null,'','/investigations/'+saved)
  openChat(saved).catch(()=>{
   $('#main').innerHTML=blank('Investigation unavailable','Check your access or return to investigations.','LockKeyhole')+btn('nav:13','Investigations','FolderOpen')
  })
 }
 $('#modal').addEventListener('close',()=>{liveEvents?.close();modelActivity([],false);if(!activeThread)sessionStorage.removeItem('ddops-thread')})
 setInterval(()=>{if(!document.hidden)observe()},15000)

}
start().catch(async e=>{
 if(!me)return locked()
 $('#main').innerHTML='<p role="alert">Workspace unavailable. Check your connection.</p><a href="'+esc(location.pathname)+'">Retry</a>'
})
function regionPanel(){
 if(!d.regions.length)return ''
 return '<article class="rows regions">'+sub('Progress by area','Select a row to inspect deliveries in that area.')+d.regions.slice(0,8).map(z=>'<button class="line" data-a="region:'+esc(z.area)+'"><strong>'+esc(z.area)+'</strong><progress value="'+z.delivered+'" max="'+z.total+'"></progress><span>'+z.delivered+' of '+z.total+' delivered</span>'+tag(z.attention+' need attention',z.attention?'orange':'green')+'</button>').join('')+'</article>'
}
function metricsPanel(){
 const groups=new Map()
 for(const r of config.recent){
  const group=r.cached?'Cached result':r.models.length?r.models.join(' + '):'Local checks'
  if(!groups.has(group))groups.set(group,[])
  groups.get(group).push(r)
 }
 if(!groups.size)return ''
 const sum=(rows,k)=>rows.reduce((a,r)=>a+(r[k]||0),0)
 return '<h3>Recent performance by workflow</h3><div class="scroll"><table><tr><th>Model path</th><th>Runs</th><th>Mean time</th><th>Human rating</th><th>Tokens</th></tr>'+[...groups].map(([k,r])=>{
  const rated=r.filter(x=>x.rating!==undefined)
  return '<tr><td>'+esc(k)+'</td><td>'+r.length+'</td><td>'+Math.round(sum(r,'elapsed')/r.length)+' ms</td><td>'+(rated.length?sum(rated,'rating')+' of '+rated.length+' accurate':'Unrated')+'</td><td>'+money(sum(r,'tokens'))+'</td></tr>'
 }).join('')+'</table></div><p>Based on the latest '+config.recent.length+' runs. Human ratings reflect the whole workflow. Missing provider usage is excluded.</p>'
}
function eventPanel(x){
 const e=x.body?.evidence||[]
 const measures=e.filter(o=>o.kind==='metric'&&o.service===x.service)
 const analyst=e.filter(o=>o.kind==='analysis')
 const logs=e.filter(o=>['log','queue','database','trace'].includes(o.kind)&&o.code!=='http_200')
 const latest=measures.at(-1)
 let result=''
 if(latest){
  const series=measures.filter(o=>o.code===latest.code)
  const low=Math.min(...series.flatMap(o=>[o.value,o.mean])),high=Math.max(...series.flatMap(o=>[o.value,o.mean+3*o.sd]))
  const line=fn=>series.map((o,i)=>(8+i*424/Math.max(1,series.length-1))+','+(94-82*(fn(o)-low)/(high-low||1))).join(' ')
  result='<h3>Service measurements</h3><div class="minichart"><div class="flex"><strong>'+esc(latest.code.replaceAll('_',' '))+'</strong><span class="spacer"></span>'+tag('Latest '+Number(latest.value.toPrecision(4)),'purple')+'</div><svg viewBox="0 0 440 105" role="img" aria-label="Value compared with alert threshold"><polyline points="'+line(o=>o.mean+o.sd*3)+'" fill="none" stroke="#ec8635" stroke-dasharray="6 4"/><polyline points="'+line(o=>o.value)+'" fill="none" stroke="#6243cb" stroke-width="2.5" stroke-linejoin="round"/></svg><small>Measured values in purple · Alert threshold in orange</small></div>'
 }
 if(x.analysis?.family==='Tracking mismatch')result+='<h3>What the customer saw</h3>'+timeline(e.filter(o=>o.kind==='journey').map(o=>[o.stage==='Scan'?'Courier scan':'Tracking page',date(o.at)+' · '+o.detail]))
 if(analyst.length)result+='<h3>Statistical analysis</h3>'+analyst.map(e=>'<p>'+esc(e.detail)+'</p>').join('')
 if(logs.length)result+='<h3>Operational evidence</h3>'+timeline(logs.slice(-5).map(o=>[({database:'Database',queue:'Processing queue',trace:'Request journey',log:'Service log'})[o.kind],date(o.at)+' · '+({database:'A database event was recorded.',queue:'A processing issue was recorded.',trace:'A request trace is available.',log:'A matching log entry was found.'})[o.kind]]))
 return result
}
