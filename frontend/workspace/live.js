import {proofCharts} from './proof.js'
export function watchSignals(root,request,esc){
 let stopped=false,timer
 // Reuse the same scoped read. Opening the comparison never invokes the model.
 function onCompare(e){if(e.target.matches?.('.compare-live'))compare()}
 function compare(){
  if(root.id!=='chat-signals')return
  const target=document.querySelector('#private-result .compare-live[open] .current-proof')
  if(!target)return
  const expanded=new Set(Array.from(target.querySelectorAll('[open]'),n=>n.dataset.trace))
  const copy=root.querySelector('.live-proof').cloneNode(true)
  for(const row of copy.querySelectorAll('details'))row.open=expanded.has(row.dataset.trace)
  const stamp=document.createElement('small')
  stamp.textContent=status.textContent
  target.replaceChildren(stamp,copy)
 }
 if(root.id==='chat-signals')document.addEventListener('toggle',onCompare,true)
 root.innerHTML='<div class="ws-item"><strong>OpenTelemetry · MCP</strong><span role="status">Reading requests…</span></div><p>Personal workspace · Up to 12 requests in the last 15 minutes on this server</p><div class="live-proof"><div class="live-plots"></div><div class="signal-list"></div></div>'
 const list=root.querySelector('.signal-list'),status=root.querySelector('[role=status]')
 async function refresh(){
  if(stopped)return
  try{
   if(document.hidden)return
   const data=await request()
   if(stopped)return
   const rows=data.recent_traces
   const open=list.querySelector('details[open]')?.dataset.trace
   status.textContent='Updated '+new Date().toLocaleTimeString()
   root.querySelector('.live-plots').innerHTML=proofCharts(rows)
   const failures=rows.filter(r=>Number(r.result)>=400)
   const metrics=rows.length?'<div class="signal-metrics"><span>'+rows.length+' traces</span><span>'+failures.length+' errors</span><span>'+Math.max(...rows.map(r=>r.ms))+' ms peak</span></div>':''
   list.innerHTML=metrics+rows.map(row=>{
    const log=data.recent_logs.find(e=>e.trace===row.trace&&e.span===row.span)
    const metric=data.recent_metrics.find(e=>e.trace===row.trace)
    return '<details class="ws-list" data-trace="'+esc(row.trace)+'" '+(open===row.trace?'open':'')+'><summary>'+esc(new Date(row.at).toLocaleTimeString())+' · '+esc(row.action)+' · HTTP '+esc(row.result)+' · '+esc(metric?.ms??'N/A')+' ms</summary><p>'+esc(log?.level)+' · '+esc(log?.event)+'</p><p>Trace <code>'+esc(row.trace)+'</code></p><p>Span <code>'+esc(row.span)+'</code></p><button data-a="signalReview:'+esc(row.trace)+'">Investigate trace</button></details>'
   }).join('')||'<p>No matching requests yet. Refresh the dashboard to capture a new request.</p>'
  }catch{if(!stopped)status.textContent='Updates interrupted · Retrying'}
  finally{if(!stopped){compare();timer=setTimeout(refresh,6000)}}
 }
 refresh()
 return ()=>{stopped=true;clearTimeout(timer);document.removeEventListener('toggle',onCompare,true)}
}

export function streetView(root,L){
 root.innerHTML='<div class="ws-list"><h2><ddops-motion name="street-map" aria-hidden="true"></ddops-motion> Device location</h2><p>OpenStreetMap receives tile requests for the visible area. Location stays in this tab. No carrier feed is connected.</p><button class="primary" id="street-open">Open street map</button> <button id="gps" hidden>Track this device</button><p role="status"></p><div id="street-area" hidden></div></div>'
 const open=root.querySelector('#street-open'),gps=root.querySelector('#gps'),area=root.querySelector('#street-area'),status=root.querySelector('[role=status]')
 let map,watch,point,accuracy,disposed=false
 function stop(){
  if(watch!=null)navigator.geolocation.clearWatch(watch)
  watch=null
  point?.remove();accuracy?.remove()
  gps.textContent='Track this device'
  status.textContent='Location tracking stopped.'
 }
 open.onclick=()=>{
  open.hidden=true;gps.hidden=false;area.hidden=false
  map=L.map(area).fitWorld()
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,referrerPolicy:'origin',attribution:'© <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'})
   .on('tileerror',()=>{status.textContent='Some map tiles could not load.'}).addTo(map)
 }
 gps.onclick=()=>{
  if(watch!=null)return stop()
  if(!navigator.geolocation){status.textContent='Location is unavailable in this browser.';return}
  gps.textContent='Stop tracking'
  status.textContent='Waiting for device location…'
  watch=navigator.geolocation.watchPosition(({coords,timestamp})=>{
   if(disposed||watch==null)return
   const pos=[coords.latitude,coords.longitude]
   const first=!point||!map.hasLayer(point)
   point?.remove();accuracy?.remove()
   point=L.circleMarker(pos,{radius:7,color:'#6326d9',fillOpacity:1}).addTo(map)
   accuracy=L.circle(pos,{radius:coords.accuracy,weight:1}).addTo(map)
   map.setView(pos,first?16:map.getZoom())
   status.textContent='Last fix '+new Date(timestamp).toLocaleTimeString()+' · ±'+Math.ceil(coords.accuracy)+' m'
  },err=>{stop();status.textContent=err.code===1?'Location denied. Allow access in your browser to try again.':'No location fix. Try again outdoors.'},{enableHighAccuracy:true,maximumAge:0,timeout:20000})
 }
 return ()=>{disposed=true;stop();map?.remove()}
}
