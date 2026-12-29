const accountAPI=(op,data)=>api('account/'+op,data)
const acctButton=(op,label)=>'<button type="button" data-acct="'+op+'">'+esc(label)+'</button>'
const acctField=(label,name,type='text',auto='off',optional=false)=>'<label>'+label+'<input name="'+name+'" type="'+type+'" autocomplete="'+auto+'" '+(optional?'':'required')+'></label>'
const acctForm=(op,body,label)=>'<form data-account="'+op+'">'+body+'<button type="submit" class="primary">'+label+'</button></form>'
const acctTime=t=>new Date(t).toLocaleString()
function acctTable(rows){
 if(!rows?.length)return '<p>No records</p>'
 const cols=Object.keys(rows[0])
 return '<div class="acctScroll"><table><thead><tr>'+cols.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+cols.map(k=>'<td>'+esc(r[k]==null?'—':['at','created','latest','oldest','expires'].includes(k)?acctTime(r[k]):String(r[k]))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
async function accountPage(mode='login',token=''){
 const policy=await accountAPI('policy')
 document.body.classList.add('juryGate')
 const root=$('#main')
 const terms='<label class="consent"><input type="checkbox" required name="terms" value="'+policy.hash+'">I accept the <a href="/terms" target="_blank" rel="noopener">Terms of service</a></label>'
 const consent='<label class="consent"><input type="checkbox" name="analytics">Share optional product events</label>'
 const email=acctField('Email','email','email','email')
 const pass=acctField('Password · 15 characters minimum','password','password','new-password')
 const choose=(op,label)=>acctButton(op,label)
 let profile
 if(['account','terms','login'].includes(mode)){
  profile=await accountAPI('me').catch(()=>null)
  if(profile&&!profile.terms)mode='terms'
  if(!profile&&mode!=='login')mode='login'
 }
 const forms={
  login:['Sign in',acctForm('login',email+acctField('Password','password','password','current-password')+'<details><summary>Authenticator or recovery code</summary>'+acctField('Code','code','text','one-time-code',true)+'</details>','Open workspace')],
  signup:['Create account',acctForm('signup',email+pass+terms+(policy.analytics?consent:''),'Send verification link')],
  resend:['Verify email',acctForm('resend',email,'Resend link')],
  forgot:['Forgot password',acctForm('forgot',email,'Send reset link')],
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
 }else if(mode==='account'&&profile){
  const p=profile
  html='<div class="acctPanel">'+(p.personalWorkspace?'':back)+'<h1>Account & privacy</h1><p>'+esc(p.email)+' · '+esc(p.role)+'</p>'+
   (p.personalWorkspace&&!p.invitations.length?'<p>Your account is verified. Ask the workspace administrator to invite this email for investigation access.</p>':'')+
   p.invitations.map(i=>acctForm('join','<input type="hidden" name="scope" value="'+esc(i.scope)+'">','Join '+esc(i.scope)+' as '+esc(i.role))).join('')+
   '<article><h2>Profile</h2>'+acctForm('profile','<label>Display name<input required maxlength="64" name="name" value="'+esc(p.name)+'"></label>','Save')+
   (policy.mail&&!p.google?acctForm('change-email',email,'Confirm new email'):'')+'</article>'+
   '<article><h2>Security</h2>'+(p.password?acctForm('password',acctField('Current password','current','password','current-password')+pass+(p.mfa?acctField('Authenticator code','code'):''),'Change password'):'Google sign-in')+
   (p.mfa?'<p>Authenticator enabled</p>':policy.mfa&&p.password?choose('mfa','Set up authenticator'):'<p>Authenticator setup unavailable</p>')+
   '<div id="enrollment"></div><h3>Sessions</h3>'+acctTable(p.sessions)+choose('logout-all','Sign out everywhere')+choose('logout','Sign out')+'</article>'+
   '<article><h2>Privacy</h2><a href="/#legal" target="_blank" rel="noopener">Policies and processors</a><p>Optional product analytics · '+(p.consent?'On':'Off')+'</p>'+
   (policy.analytics||p.consent?choose('consent',p.consent?'Withdraw consent':'Allow analytics'):'<p>PostHog is not configured.</p>')+
   choose('export','Download personal data')+acctTable(p.choices.map(c=>({purpose:c.purpose,allowed:!!c.value,at:c.at,version:c.hash.slice(0,10)})))+
   acctForm('request','<select name="kind" aria-label="Request type"><option>correction</option><option>grievance</option><option>vendor erasure</option></select><input name="note" maxlength="300" required placeholder="Describe your request without secrets">','Send request')+acctTable(p.requests)+'</article>'+
   '<article><h2>Security activity</h2>'+acctTable(p.events)+'</article>'+
   (p.role==='admin'?'<section id="accountOps">Loading operations…</section>':'')+
   '<article><h2>Delete account</h2><p>Access ends immediately. Shared records and vendor copies require review. Type DELETE to confirm.</p>'+acctForm('delete',acctField('Confirmation','confirm'),'Request deletion')+'</article></div>'
 }else{
  const [title,form]=forms[mode]||forms.login
  const primaryGoogle=mode==='login'&&policy.google&&!policy.mail
  const googleForm=policy.google&&mode==='login'?acctForm('google',terms,'Continue with Google'):''
  const mailNotice=policy.mailState==='ip_blocked'?'Brevo blocked the server IP.':policy.mailState==='unconfigured'?'Email is not configured.':'Email is temporarily unavailable.'
  html='<div class="accessFrame"><section class="accessHero"><div class="juryBrand">'+cube+' DDopS AI</div><div class="accessArt" aria-hidden="true"><div class="accessOrbit"></div><div class="prism"><i></i><i></i><i></i><i></i><b></b></div></div><div class="accessStory"><h2>Trace the failure.<br><em>See the evidence.</em></h2></div></section>'+
   '<section class="juryCard"><h1>'+title+'</h1>'+
   (primaryGoogle?googleForm+'<details class="passwordLogin"><summary>Sign in with an existing password</summary>'+form+'</details>':
    (!policy.mail&&['signup','resend','forgot'].includes(mode)?'<p>Email registration and reset are paused.</p>':form)+googleForm)+
   (!policy.mail&&mode==='login'?'<p class="mailStatus" role="status">'+(primaryGoogle?'Email registration and reset are paused.':mailNotice+' Registration and reset are paused.')+'</p>':'')+
   '<div class="acctLinks">'+(mode==='login'?(policy.mail?choose('signup','Create account')+choose('forgot','Forgot password?')+choose('resend','Resend verification'):''):choose('login','Sign in'))+'</div><nav class="accountDocs"><a href="/about">About</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/#legal" target="_blank" rel="noopener">All notices</a></nav></section></div>'
 }
 root.innerHTML=html+'<div id="accountStatus" role="status"></div>'
 const status=$('#accountStatus')
 if(mode==='google-error')status.textContent='Google sign-in failed. Check your account and try again.'
 if($('#findLaw'))$('#findLaw').oninput=e=>root.querySelectorAll('article').forEach(x=>x.hidden=!x.textContent.toLowerCase().includes(e.target.value.toLowerCase()))
 async function perform(op,b,button){
  if(button)button.disabled=true
  try{
   if(op==='logout'){await fetch('/api/logout',{method:'POST'});return leave()}
   const data=await accountAPI(op,b)
   if(data.location)return location.assign(data.location)
   if(data.logout||op==='terms')return leave()
   if(op==='login')return data.terms?leave():accountPage('terms')
   if(op==='mfa'){
    $('#enrollment').innerHTML='<p>Enter this key in your authenticator</p><code>'+esc(data.seed)+'</code>'+acctForm('confirm-mfa',acctField('Six-digit code','code'),'Enable MFA')
    return
   }
   if(data.codes){
    root.innerHTML='<section class="acctPanel"><h1>Save your recovery codes</h1><pre>'+esc(data.codes.join('\n'))+'</pre>'+back+'</section>'
    return
   }
   if(op==='export')return download('ddops-account.json',JSON.stringify(data,null,2),'application/json')
   if(data.message){await accountPage('login');$('#accountStatus').textContent=data.message;return}
   await accountPage('account')
  }catch(e){status.textContent=e.message}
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
  if(['resolve','remove'].includes(op)&&!confirm('Confirm this action for the selected record?'))return
  perform(op,{value:!profile?.consent,actor:button.dataset.actor,id:button.dataset.id},button)
 }
 if($('#accountOps'))await loadOperations()
}
function leave(){sessionStorage.clear();location.replace('/');if(!location.hash)location.reload()}
function accountRoute(){location.hash='account';location.reload()}
async function loadOperations(){
 const node=$('#accountOps')
 if(!node)return
 try{
  const r=await accountAPI('operations')
  node.innerHTML='<article><h2>Team access</h2>'+acctForm('invite',acctField('Invite by email','email','email')+'<select name="role" aria-label="Role"><option>viewer</option><option>jury</option><option>operator</option><option>reviewer</option></select>','Invite')+
   acctTable(r.team)+r.team.filter(x=>x.role!=='admin'&&x.state==='active').map(x=>'<button type="button" data-acct="remove" data-actor="'+esc(x.id)+'">Remove '+esc(x.name||x.id)+'</button>').join('')+'</article>'+
   '<article><h2>Privacy requests</h2>'+acctTable(r.requests)+r.requests.filter(x=>x.status==='open').map(x=>'<button type="button" data-acct="resolve" data-id="'+esc(x.id)+'">'+(x.kind==='deletion'?'Erase profile':'Mark reviewed')+' · '+esc(x.id)+'</button>').join('')+'</article>'+
   '<article><h2>Operations</h2><div id="jobStatus"></div></article><article><h2>Security audit</h2>'+acctTable(r.security)+'</article>'
  function paint(data){
   $('#jobStatus').innerHTML='<h3>Playbook ranking cache</h3>'+acctTable([data.cache])+acctButton('invalidate','Clear rankings')+'<p>Web process · '+data.memory_mb+' MB</p>'+'<p>Outbox worker · '+(data.worker.last?acctTime(data.worker.last):'Awaiting first cycle')+'</p>'+acctTable(data.jobs)+'<h3>Investigations</h3>'+acctTable(data.queue)+'<h3>Delivery failures</h3>'+acctTable(data.worker.breakers)+'<h3>Offline evaluation · signal detection and retrieval</h3>'+acctTable(data.evaluation)+'<h3>Consented events · last 7 days</h3><p>'+data.activity.daily+' active today · '+data.activity.weekly+' active this week. Accepted counts show ingestion responses.</p>'+acctTable(data.funnel)+'<p>PostHog deletion receipts pending · '+data.erasures.pending+'</p>'
  }
  paint(r)
  async function update(){
   if(!node.isConnected||!$('#jobStatus'))return
   try{if(!document.hidden)paint(await accountAPI('operations'))}
   catch{$('#jobStatus').textContent='Updates unavailable. Sign in again.';return}
   setTimeout(update,10000)
  }
  setTimeout(update,10000)
 }catch(e){node.textContent=e.message}
}
