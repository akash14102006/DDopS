import {personalDashboard} from './workspace/personal.js'
import {settings} from './settings/index.js'
const accountAPI=(op,data)=>api('account/'+op,data)
const acctButton=(op,label)=>'<button type="button" data-acct="'+op+'">'+esc(label)+'</button>'
const acctField=(label,name,type='text',auto='off',optional=false)=>'<label>'+label+'<input name="'+name+'" type="'+type+'" autocomplete="'+auto+'" '+(optional?'':'required')+'></label>'
const acctForm=(op,body,label)=>'<form data-account="'+op+'">'+body+'<button type="submit" class="primary">'+label+'</button></form>'
async function accountPage(mode='login',token='',googleError=false){
 const policy=await accountAPI('policy')
 document.body.classList.add('juryGate')
 const root=$('#main')
 const terms='<label class="consent"><input type="checkbox" required name="terms" value="'+policy.hash+'">I accept the <a href="/terms" target="_blank" rel="noopener">Terms of service</a></label>'
 const consent='<label class="consent"><input type="checkbox" name="analytics">Share optional product events</label>'
 const email=acctField('Email','email','email','email')
 const pass=acctField('Password · 15 characters minimum','password','password','new-password')
 const choose=(op,label)=>acctButton(op,label)
 let profile
 if(['account','terms','login','personal'].includes(mode)){
  profile=await accountAPI('me').catch(()=>null)
  if(profile&&!profile.terms)mode='terms'
  if(!profile&&mode!=='login')mode='login'
 }
 const forms={
  login:['Sign in',acctForm('login',email+acctField('Password','password','password','current-password')+'<details><summary>Authenticator or recovery code</summary>'+acctField('Code','code','text','one-time-code',true)+'</details>','Open workspace')],
  signup:['Create account',acctForm('signup',email+pass+terms+(policy.analytics?consent:''),'Send verification link')],
  resend:['Verify email',acctForm('resend',email,'Resend link')],
  forgot:['Forgot password',acctForm('forgot',email,'Send reset link')],
  setup:['Add a password',acctForm('set-password','<p>Use the browser where you signed in with Google. All sessions will end after you save.</p>'+pass,'Save and sign out')],
  reset:['Reset password',acctForm('reset',pass,'Set password')],
  email:['Confirm new email',acctForm('email','','Confirm change')],
  verify:['Verify email',acctForm('verify',acctField('Registration password','password','password','current-password'),'Verify email')],
  terms:['Updated terms',acctForm('terms',terms,'Accept and continue')]
 }
 const back='<a href="/" data-acct="home">Return to DDopS</a>'
 let html=''
 if(mode==='legal'){
  html='<div class="acctPanel">'+back+'<h1>Privacy & terms</h1><p>'+esc(policy.status)+' · '+esc(policy.version)+'</p><input id="findLaw" aria-label="Search policies" placeholder="Search policies">'+
  [policy,...policy.versions].map((v,i)=>'<h2>'+(i?'Previous version '+esc(v.version):'Current notices')+'</h2>'+Object.entries(v.documents).map(([k,x])=>'<article><h3>'+esc(k)+'</h3><p>'+esc(x)+'</p></article>').join('')).join('')+(policy.contact?'<p>'+esc(policy.contact)+'</p>':'')+'</div>'
 }else if(mode==='personal'&&profile){
  return personalDashboard({api:accountAPI,icon,cube,download,profile,policy})
 }else if(mode==='account'&&profile){
  return settings({api:accountAPI,icon,cube,download,profile,policy})
 }else{
  const [title,form]=forms[mode]||forms.login
  const primaryGoogle=mode==='login'&&policy.google&&!policy.mail
  const googleForm=policy.google&&mode==='login'?acctForm('google',terms,'Continue with Google'):''
  const mailNotice=policy.mailState==='ip_blocked'?'Brevo blocked the server IP.':policy.mailState==='unconfigured'?'Email is not configured.':'Email is temporarily unavailable.'
  html='<div class="accessFrame"><section class="accessHero"><div class="juryBrand">'+cube+' DDopS AI</div><div class="accessArt" aria-hidden="true"><div class="accessOrbit"></div><div class="prism"><i></i><i></i><i></i><i></i><b></b></div></div><div class="accessStory"><h2>Trace the failure.<br><em>See the evidence.</em></h2></div></section>'+
   '<section class="juryCard"><h1>'+title+'</h1>'+
   (mode==='login'?'<div id="loginNotice" role="alert" tabindex="-1" hidden></div>':'')+
   (primaryGoogle?googleForm+'<details class="passwordLogin"><summary>Sign in with an existing password</summary>'+form+'</details>':
    (!policy.mail&&['signup','resend','forgot'].includes(mode)?'<p>Email registration and reset are paused.</p>':form)+googleForm)+
   (!policy.mail&&mode==='login'?'<p class="mailStatus" role="status">'+(primaryGoogle?'Email registration and reset are paused.':mailNotice+' Registration and reset are paused.')+'</p>':'')+
   '<div class="acctLinks">'+(mode==='login'?(policy.mail?choose('signup','Create account')+choose('forgot','Forgot password?')+choose('resend','Resend verification'):''):choose('login','Sign in'))+'</div><nav class="accountDocs"><a href="/about">About</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/#legal" target="_blank" rel="noopener">All notices</a></nav></section></div>'
 }
 root.innerHTML=html+'<div id="accountStatus" role="status"></div>'
 const status=$('#accountStatus')
 if(googleError){
  const notice=$('#loginNotice')||status
  notice.hidden=false
  notice.textContent='Google sign-in didn’t finish. Try again or use your existing password. If you enabled MFA, use your password and authenticator.'
  if(typeof googleError==='string'){
   const ref=document.createElement('small')
   ref.textContent='Support reference · '+googleError
   notice.append(ref)
  }
  notice.focus()
 }
 if($('#findLaw'))$('#findLaw').oninput=e=>root.querySelectorAll('article').forEach(x=>x.hidden=!x.textContent.toLowerCase().includes(e.target.value.toLowerCase()))
 async function perform(op,b,button){
  if(button)button.disabled=true
  try{
   if(op==='logout'){await fetch('/api/logout',{method:'POST'});return leave()}
   const data=await accountAPI(op,b)
   if(data.location){
    sessionStorage.removeItem('ddops-return')
    if(location.pathname!=='/')sessionStorage.setItem('ddops-return',location.pathname)
    return location.assign(data.location)
   }
   if(data.logout||op==='terms')return leave()
   if(op==='login')return data.terms?(location.pathname!=='/'?location.reload():leave()):accountPage('terms')
   if(data.message){
    await accountPage('login')
    const notice=$('#loginNotice')||$('#accountStatus')
    notice.setAttribute('role','status')
    const hints=[data.message]
    if(op==='forgot'){
     if(policy.google)hints.push('Only used Google? Continue with Google, then open Settings → Security to add a DDopS password.')
     if(policy.mail)hints.push('Still signing up? Choose Resend verification.')
    }
    notice.textContent=hints.join(' ')
    if(data.reference){
     const ref=document.createElement('small')
     ref.textContent='Support reference · '+data.reference
     notice.append(ref)
    }
    notice.hidden=false
    notice.focus()
    return
   }
   await accountPage('account')
  }catch(e){
   const notice=$('#loginNotice')
   if(op!=='login'||!notice||e.status!==401){status.textContent=e.message;return}
   const login=root.querySelector('[data-account="login"]')
   const factor=/authenticator|reused code/i.test(e.message)
   const hints=[e.message]
   if(factor){
    login.querySelector('details').open=true
    login.elements.code.value=''
   }else{
    if(policy.google)hints.push('Registered with Google? Use Continue with Google.')
    if(policy.mail)hints.push('New here? Create an account, then confirm your verification link.')
   }
   notice.setAttribute('role','alert')
   notice.textContent=hints.join(' ')
   if(e.reference){
    const ref=document.createElement('small')
    ref.textContent='Support reference · '+e.reference
    notice.append(ref)
   }
   notice.hidden=false
   notice.focus()
   if(factor)login.elements.code.focus()
  }
  finally{if(button)button.disabled=false}
 }
 root.onsubmit=e=>{
  if(!e.target.dataset.account)return
  e.preventDefault()
  const b=Object.fromEntries(new FormData(e.target))
  if(b.analytics)b.analytics=true
  if(token)b.token=token
  perform(e.target.dataset.account,b,e.submitter)
 }
 root.onclick=e=>{
  const button=e.target.closest('[data-acct]')
  if(!button)return
  const op=button.dataset.acct
  if(op==='home'){e.preventDefault();return leave()}
  if(forms[op])return accountPage(op)
  perform(op,{},button)
 }

}
function leave(){sessionStorage.clear();if(location.pathname==='/'&&!location.hash&&!location.search)location.reload();else location.replace('/')}
function accountRoute(){location.assign('/settings/profile')}
