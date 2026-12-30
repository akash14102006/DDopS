export async function agentPanel(root,api){
 root.innerHTML=`<form><label for="private-query">Investigate my account activity</label>
 <textarea id="private-query" required maxlength="1200" placeholder="Describe a sign-in or account issue…"></textarea>
 <div class="pa-controls"><small>Groq receives your question and five recent activity events. Leave out sensitive details.</small>
 <button class="primary" disabled>Investigate</button></div></form>
 <div role="status"></div><div class="pa-usage" aria-live="polite"></div>`
 const form=root.querySelector('form'),send=form.querySelector('button'),status=root.querySelector('[role=status]'),usage=root.querySelector('.pa-usage')
 async function refresh(){
  try{
   const u=await api('personal-usage',{})
   usage.textContent=u.model+' · Requests and tokens including reservations'
   for(const w of u.windows){
    const line=document.createElement('div')
    line.textContent=w.label+' · '+w.count+' / '+w.requests+' requests · '+w.used+' / '+w.tokens+' tokens'
    usage.append(line)
   }
   send.disabled=!u.ready
   if(!u.ready)status.textContent='Groq is unavailable. The server needs a configured API key.'
  }catch(e){status.textContent=e.message;send.disabled=true}
 }
 form.onsubmit=async e=>{
  e.preventDefault()
  if(send.disabled)return
  send.disabled=true
  status.textContent='Request submitted…'
  try{
   const result=await api('personal-ask',{question:form.querySelector('textarea').value})
   status.textContent=result.answer+'\n\n'+result.model+' · '+(result.tokens??'Unknown')+' tokens'
  }catch(e){status.textContent=e.message}
  await refresh()
 }
 await refresh()
}
