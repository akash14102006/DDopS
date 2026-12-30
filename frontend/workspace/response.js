import {reportProof} from './proof.js'
import {esc} from '../settings/ui.js'
const labels={request:'Request received',read_signals:'Reading private telemetry',inference:'Groq analyzing evidence',intake:'Parsed evidence',groq:'Groq response',review:'Checked response format',diagnosis:'Analysis returned',sql:'Checked database signals',metric:'Checked metrics',trace:'Checked traces',api:'Checked API signals',code:'Checked code references',log:'Checked log patterns'}
const label=e=>labels[e.action]||e.action.replace(/^mcp_/,'MCP · ').replaceAll('_',' ')
const metric=(e)=>e.result==='running'?'In progress':e.action==='groq'||e.action.startsWith('observed_')?'HTTP '+e.result:e.result==='ok'?'Done':e.result
export function activity(events,open=false){
 if(!events.length)return ''
 return '<details class="run-steps" '+(open?'open':'')+'><summary>Investigation activity · '+events.length+'</summary>'+events.map(e=>
 '<div class="run-step"><time>'+esc(new Date(e.at).toLocaleTimeString())+'</time><span>'+esc(label(e))+(e.trace?' · <code>'+esc(e.trace.slice(0,10))+'</code>':'')+'</span><small>'+esc(metric(e))+(e.ms!=null?' · '+esc(e.ms)+' ms':'')+'</small></div>').join('')+'</details>'
}
const clean=s=>esc(s.replace(/^(?:[-*•]|\d+[.)])\s*/,'').replaceAll('**','').replaceAll('##','').trim()).replace(/`([^`]+)`/g,'<code>$1</code>')
export function answer(r,chat=false){
 const events=r.evidence||[],receipt=events.find(e=>e.action==='groq')
 const lines=r.answer.trim().split(/\n+/).filter(s=>s.trim())
 const {intro,proof}=reportProof(events)
 let explanation=''
 const rows=[],points=[]
 const finding=lines.shift()||''
 for(const line of lines){
  if(/^Explain:/i.test(line)){explanation=line.slice(8).trim();continue}
  const match=/^(?:[-*•]\s*)?(Evidence|Cause|Likely cause|Next step|Verify|Validation|Impact):\s*(.+)$/i.exec(line.replaceAll('**','').trim())
  if(match)rows.push([/cause/i.test(match[1])?'Possible cause':/^evidence$/i.test(match[1])?'AI reading':match[1],match[2]])
  else points.push(line)
 }
 const observations=events.filter(e=>e.action.startsWith('observed_'))
 if(!rows.length)rows.push(['Model',r.model],['Tokens',r.tokens??'Unknown'])
 if(observations.length)rows.push(['Requests',observations.length+' analyzed · '+observations.filter(e=>Number(e.result)>=400).length+' HTTP errors'])
 const cite=text=>clean(text).replace(/\bR([1-9]\d*)\b/g,(ref,n)=>{
  const row=observations[Number(n)-1]
  return row?.trace?'<button type="button" data-proof="'+esc(row.trace)+'">'+ref+'</button>':'Unverified reference'
 })
 const attachment=JSON.stringify({report:r.id,model:r.model,tokens:r.tokens,evidence:events},null,2)
 const table='<table aria-label="Investigation summary"><tbody>'+rows.map(([k,v])=>'<tr><th scope="row">'+esc(k)+'</th><td>'+cite(String(v))+'</td></tr>').join('')+'</tbody></table>'
 const bullets=points.length?'<ul>'+points.slice(0,4).map(line=>'<li>'+clean(line)+'</li>').join('')+'</ul>':''
 return '<article class="run-answer">'+intro+'<small>AI interpretation · Check against the attached records</small><strong><u>'+cite(finding)+'</u></strong>'+(explanation?'<p class="brief-intro">'+cite(explanation)+'</p>':'')+bullets+
 (points.length>4?'<details><summary>More detail</summary><p>'+points.slice(4).map(clean).join('<br>')+'</p></details>':'')+
 proof+(chat?'<details class="compare-live"><summary>Compare with live requests</summary><p>Updates every 6 seconds while this tab is open. These requests are separate from the saved evidence.</p><div class="current-proof"></div></details>':'')+table+'<button type="button" data-receipt="'+esc(attachment)+'">Download evidence</button><small><em>'+esc(r.model)+' · '+esc(r.tokens??'Unknown')+' tokens'+(receipt?' · HTTP '+esc(receipt.result)+' · '+esc(receipt.ms)+' ms':'')+'</em></small>'+activity(events)+'</article>'
}
export async function streamAsk(body,update){
 const response=await fetch('/api/account/personal-ask',{method:'POST',headers:{'X-DDOps':'console','Content-Type':'application/json'},body:JSON.stringify({...body,stream:true})})
 const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
 let buffer=''
 while(true){
  const {done,value}=await reader.read()
  buffer+=value||''
  const lines=buffer.split('\n')
  buffer=lines.pop()
  if(done&&buffer)lines.push(buffer)
  for(const line of lines.filter(Boolean)){
   const packet=JSON.parse(line)
   if(packet.error)throw Error(packet.error)
   if(packet.event)update(packet.event)
   if(packet.report)return packet.report
  }
  if(done)throw Error('Connection interrupted. Check Reports before retrying.')
 }
}
export function voice(button,field,status){
 const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition
 let mic
 function reset(){mic=null;button.setAttribute('aria-pressed','false');button.title='Dictate question'}
 button.onclick=()=>{
  if(mic){mic.stop();return}
  if(!Recognition){status.textContent='Voice recognition is unavailable here. Try Chrome or Edge.';return}
  if(!confirm('Your browser may send audio to its speech service. Start dictation? Review the transcript before sending.'))return
  const prefix=field.value.trim(),session=mic=new Recognition()
  session.lang=navigator.language;session.interimResults=true;session.continuous=true
  session.onstart=()=>{button.setAttribute('aria-pressed','true');button.title='Stop dictation';status.textContent='Listening… Press the microphone to stop.'}
  session.onresult=e=>{
   if(session!==mic)return
   field.value=[prefix,...Array.from(e.results,r=>r[0].transcript)].join(' ').trim().slice(0,field.maxLength)
   field.dispatchEvent(new Event('input',{bubbles:true}))
  }
  session.onerror=e=>{reset();status.textContent='Voice input stopped · '+e.error}
  session.onend=()=>{if(session===mic){reset();status.textContent='Review your message before sending.'}}
  try{session.start()}catch{reset();status.textContent='Microphone unavailable.'}
 }
 reset()
 return ()=>{if(mic){mic.onstart=mic.onerror=mic.onend=null;mic.abort();reset()}}
}
