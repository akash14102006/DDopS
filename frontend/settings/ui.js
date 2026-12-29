export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const label=v=>esc(String(v??'').replace(/[-_]+/g,' ').replace(/^./,s=>s.toUpperCase())||'Not available')
export const date=t=>t?esc(new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})):'Not recorded'
export const initials=p=>esc((p.name?.trim()||p.email.split('@')[0]).split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase())
export const badge=(s,tone='')=>'<span class="st-badge '+tone+'">'+esc(s)+'</span>'
export const enabled=v=>badge(v?'Enabled':'Disabled',v?'on':'')
export const button=(op,text,kind='',extra='')=>'<button type="button" data-acct="'+op+'" class="'+kind+'" '+extra+'>'+esc(text)+'</button>'
export const field=(title,name,type='text',extra='')=>'<label>'+title+'<input required type="'+type+'" name="'+name+'" '+extra+'></label>'
export const form=(op,content,submit,kind='accent')=>'<form data-account="'+op+'">'+content+'<button type="submit" class="'+kind+'">'+esc(submit)+'</button></form>'
export const block=(title,html)=>'<section class="st-block"><h2>'+esc(title)+'</h2>'+html+'</section>'
export const row=(title,detail='',action='')=>'<div class="st-row"><div><strong>'+title+'</strong>'+(detail?'<p>'+detail+'</p>':'')+'</div>'+action+'</div>'
export const empty=text=>'<p class="st-empty">'+esc(text)+'</p>'
export const mailHelp='<p class="st-help">Email delivery is paused. Ask your administrator to check the mail connection.</p>'
const descriptions={'set-password':'Added a sign-in password','setup-link':'Requested password setup',login:'Signed in',logout:'Signed out','logout-all':'Signed out everywhere',profile:'Updated profile',mfa:'Started authenticator setup','confirm-mfa':'Enabled authenticator',registration:'Created account',verify:'Verified email',password:'Changed password',reset:'Reset password',consent:'Updated analytics consent',notifications:'Updated sign-in alerts',export:'Downloaded account data',callback:'Google sign-in',bootstrap:'Administrator setup',invite:'Invited a teammate',request:'Submitted privacy request',join:'Joined workspace'}
export function events(records){
 return records.map(e=>row(e.result==='denied'?({operations:'Tried to open administration',password:'Tried to change password',login:'Tried to sign in',delete:'Tried to delete account'}[e.action]||label(e.action)+' attempt'):descriptions[e.action]||label(e.action),date(e.at),badge(e.result==='ok'?'Successful':e.result==='denied'?'Denied':String(e.result).replaceAll('_',' '),e.result==='ok'?'on':'warn'))).join('')||empty('No activity recorded yet.')
}
