import {button,esc,form,field} from './ui.js'
import qrcode from 'qrcode-generator'

function authenticatorCode(email,seed){
 const qr=qrcode(0,'M')
 qr.addData('otpauth://totp/DDopS:'+encodeURIComponent(email)+'?secret='+encodeURIComponent(seed)+'&issuer=DDopS&algorithm=SHA1&digits=6&period=30')
 qr.make()
 const canvas=document.createElement('canvas'),size=qr.getModuleCount(),scale=5
 canvas.width=canvas.height=(size+8)*scale
 canvas.setAttribute('role','img')
 canvas.setAttribute('aria-label','Scan with your authenticator app')
 const pen=canvas.getContext('2d')
 pen.fillStyle='#fff'
 pen.fillRect(0,0,canvas.width,canvas.height)
 pen.fillStyle='#000'
 for(let r=0;r<size;r++)for(let c=0;c<size;c++){
  if(qr.isDark(r,c))pen.fillRect((c+4)*scale,(r+4)*scale,scale,scale)
 }
 return canvas
}

const prompts={
 'decline-access':['Decline access?','This person can request access again after 24 hours.','Decline'],
 'cancel-access':['Withdraw your request?','Your account will remain private.','Withdraw'],
 delete:['Request account deletion?','You will lose access on all devices. This starts a deletion review.','Request deletion'],
 'logout-all':['Sign out everywhere?','Your current session and all other sessions will end.','Sign out everywhere'],
 remove:['Remove this teammate?','Their access to this workspace will end immediately.','Remove teammate'],
 resolve:['Complete this review?','This closes the privacy request. For account deletions, this also erases the profile.','Complete review'],
 invalidate:['Clear playbook rankings?','Rankings will be recalculated when needed.','Clear rankings']
}
const messages={
 'request-access':'Request submitted.', 'approve-access':'Invitation queued.', 'cancel-access':'Request withdrawn.', 'decline-access':'Request declined.',
 'setup-link':'Setup email queued. Open the link in this browser within five minutes of sign-in. If it does not arrive, sign in with Google again and request a new link.',
 profile:'Profile saved.',notifications:'Sign-in alerts updated.',consent:'Sharing preference saved.',
 'change-email':'Check your new address for a confirmation link.',invite:'Invitation queued.',
 request:'Request submitted.',remove:'Access removed.',resolve:'Review completed.',invalidate:'Rankings cleared.'
}
export function bindActions(root,ctx,paint){
 const dialog=root.querySelector('#st-dialog')
 const status=root.querySelector('#st-status')
 let pending=false,selection={}
 const announce=(text,error=false)=>{
  const el=dialog.open?dialog.querySelector('[role=alert]'):status
  el.classList.toggle('st-error',error)
  el.textContent=text
  if(text)el.scrollIntoView({block:'nearest'})
 }
 function confirmAction(op,data){
  selection=data
  const [title,detail,submit]=prompts[op]
  const verify=op==='delete'?field('Type DELETE to confirm','confirm','text','autocomplete="off" pattern="DELETE"'):''
  dialog.innerHTML='<h2 id="st-question">'+title+'</h2><p>'+detail+'</p><div role="alert"></div>'+
    form(op,verify+button('cancel','Cancel','','autofocus'),submit,op==='logout-all'?'accent':'destructive')
  dialog.showModal()
 }
 function exit(){sessionStorage.clear();location.replace('/')}
 async function run(op,body,control){
  if(pending)return
  if(op==='retry')return location.reload()
  pending=true
  control.disabled=true
  announce('Working…')
  try{
   if(op==='logout'){
    const response=await fetch('/api/logout',{method:'POST'})
    if(!response.ok)throw Error('Sign out failed. Please try again.')
    return exit()
   }
   const data=await ctx.api(op,body)
   if(data.logout)return exit()
   dialog.close()
   announce('')
   if(data.seed){
    const area=root.querySelector('#enrollment')
    area.innerHTML='<p>Scan with your authenticator. Keep the QR code and setup key private.</p>'+
      '<details><summary>Enter a setup key instead</summary><code>'+esc(data.seed)+'</code></details>'+
      form('confirm-mfa',field('Six-digit code','code','text','inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}"'),'Verify and enable')
    area.querySelector('p').after(authenticatorCode(ctx.profile.email,data.seed))
    window.addEventListener('pagehide',()=>document.querySelector('#enrollment')?.replaceChildren(),{once:true})
    area.querySelector('input').focus()
    return
   }
   if(data.codes){
    root.innerHTML='<section class="st-wrap"><h1>Save your recovery codes</h1><p>Store these offline before signing in again. Each code works once.</p><pre>'+esc(data.codes.join('\n'))+'</pre><a href="/">Sign in</a></section>'
    return
   }
   if(op==='export'){
    ctx.download('ddops-account.json',JSON.stringify(data,null,2),'application/json')
    return announce('Download started.')
   }
   await paint(true)
   announce(messages[op]||'Saved.')
  }catch(e){announce(e.message||'Unable to save. Please retry.',true)}
  finally{pending=false;control.disabled=false}
 }
 dialog.oncancel=e=>{if(pending)e.preventDefault()}
 root.onsubmit=e=>{
  const op=e.target.dataset.account
  if(!op)return
  e.preventDefault()
  const data=Object.fromEntries(new FormData(e.target))
  run(op,dialog.contains(e.target)?{...selection,...data}:data,e.submitter||e.target.querySelector('[type=submit]'))
 }
 root.onclick=e=>{
  const target=e.target.closest('[data-acct]')
  if(!target||pending)return
  const {acct:op,id,actor}=target.dataset
  if(op==='cancel')return dialog.close()
  if(prompts[op])return confirmAction(op,{id,actor})
  const value=op==='notifications'?!ctx.profile.loginEmail:!ctx.profile.consent
  run(op,['consent','notifications'].includes(op)?{value}:{},target)
 }
}
