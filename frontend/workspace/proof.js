import {esc} from '../settings/ui.js'

const colors=['#178362','#bc413d','#b57719','#6557b1','#51637a']
const http=e=>/^[1-5]\d\d$/.test(String(e.result))?'HTTP '+e.result:'No HTTP status'
const time=e=>new Date(Number(e.at)).toISOString().slice(11,23)
const ms=e=>Number.isFinite(e.ms)?e.ms+' ms':'Unavailable'
export function proofCharts(input){
 const rows=[...input].sort((a,b)=>a.at-b.at)
 if(!rows.length)return ''
 const groups=[...new Set(rows.map(http))]
 let offset=0
 const parts=groups.map((name,i)=>{
  const n=rows.filter(e=>http(e)===name).length
  const start=offset
  offset+=100*n/rows.length
  const color=colors[i%colors.length]
  return {name,n,color,arc:color+' '+start+'% '+offset+'%'}
 })
 const max=Math.max(1,...rows.map(e=>Number.isFinite(e.ms)?e.ms:0))
 return '<div class="proof-charts"><figure><figcaption>Request outcomes</figcaption><div class="proof-mix"><div class="proof-pie" aria-hidden="true" style="background:conic-gradient('+parts.map(p=>p.arc).join(',')+')"></div><div>'+parts.map(p=>'<div><i style="background:'+p.color+'"></i>'+esc(p.name)+' · <b>'+p.n+'</b></div>').join('')+'</div></div></figure>'+
 '<figure><figcaption>Response time · milliseconds</figcaption><div class="proof-bars">'+rows.map(e=>{
  const tip=time(e)+' UTC · '+http(e)+' · '+ms(e)
  return '<button type="button" title="'+esc(tip)+'" aria-label="'+esc(tip)+'" data-proof="'+esc(e.trace)+'"><span style="height:'+(Number.isFinite(e.ms)?100*e.ms/max:0)+'%"></span></button>'
 }).join('')+'</div><small>Oldest → newest · Select a bar for proof</small></figure></div>'
}
export function reportProof(events){
 const rows=events.filter(e=>e.action.startsWith('observed_')&&e.trace)
 const config=events.find(e=>e.action==='fedex_config')
 const receipt=events.find(e=>e.action==='groq')
 const failures=rows.filter(e=>Number(e.result)>=400)
 const slowest=rows.filter(e=>Number.isFinite(e.ms)).sort((a,b)=>b.ms-a.ms)[0]
 const highlight=failures[0]||slowest
 const detail=highlight?' '+highlight.action.slice(9).replaceAll('_',' ')+' '+(failures.length?'returned '+http(highlight):'took '+ms(highlight)+', the longest response in this sample')+' (R'+(rows.indexOf(highlight)+1)+').':''
 const context=rows.length?
 'I checked '+rows.length+' private '+(rows.length===1?'request':'requests')+'. '+(failures.length?failures.length+' returned an HTTP error. Open the trace below to see which operation failed.':'None returned an HTTP error. This sample alone can’t establish the health of other services.'):
 'This report has no matching request traces. Treat the analysis as guidance until you verify it against a log or trace.'
 const fact=config?' FedEx is disabled in the web configuration. That setting doesn’t tell us whether the scheduler is running.':''
 const details=rows.map((e,i)=>'<details class="proof-row" data-trace="'+esc(e.trace)+'"><summary>R'+(i+1)+' · '+esc(e.action.slice(9))+' · '+esc(http(e))+' · '+esc(ms(e))+'</summary><p>'+esc(new Date(e.at).toISOString())+' · '+esc(e.level)+' '+esc(e.event)+'</p><p>Trace <code>'+esc(e.trace)+'</code><br>Span <code>'+esc(e.span)+'</code></p></details>').join('')
 const source=config?'<p>Web configuration · FEDEX_ENABLED=false · '+esc(new Date(config.at).toISOString())+'</p>':''
 const call=receipt?'<details class="proof-row"><summary>Model receipt · HTTP '+esc(receipt.result)+'</summary><p>'+esc(new Date(receipt.at).toISOString())+' · '+esc(receipt.input??'Unknown')+' input · '+esc(receipt.output??'Unknown')+' output tokens</p><code>'+esc(receipt.providerId||'Provider ID unavailable')+'</code></details>':''
 return {intro:'<p class="brief-intro">'+esc(context+detail+fact)+'</p>',proof:'<section class="proof-block"><h3>Saved evidence</h3>'+source+proofCharts(rows)+details+call+'</section>'}
}
document.addEventListener('click',e=>{
 const exportButton=e.target.closest('[data-receipt]')
 if(exportButton){
  const url=URL.createObjectURL(new Blob([exportButton.dataset.receipt],{type:'application/json'}))
  const a=document.createElement('a')
  a.href=url;a.download='ddops-evidence.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1500)
  return
 }
 const bar=e.target.closest('[data-proof]')
 if(!bar)return
 const box=bar.closest('.live-proof,.run-answer')
 const row=Array.from(box.querySelectorAll('[data-trace]')).find(r=>r.dataset.trace===bar.dataset.proof)
 if(row){row.open=true;row.scrollIntoView({block:'nearest'});row.querySelector('summary').focus({preventScroll:true})}
})
