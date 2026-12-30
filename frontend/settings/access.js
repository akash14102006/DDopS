import {esc,button,form,date,label} from './ui.js'

export function access({profile:p,icon},compact=false){
 const invited=p.invitations.filter(i=>i.scope==='local')
 const pending=p.access?.state==='pending'
 const declined=p.access?.state==='declined'
 const action=invited.length?invited.map(i=>form('join','<input type="hidden" name="scope" value="local">','Join DDopS as '+esc(i.role))).join(''):
  pending?button('cancel-access','Withdraw request'):button('request-access','Request access','accent')
 return '<section class="access-panel"><div class="access-icon">'+icon('Users',26)+'</div>'+
  '<div><small>DDopS shared workspace</small><h2>'+(invited.length?'You’re invited':pending?'Waiting for an administrator':'Request workspace access')+'</h2>'+
  '<p>Your account is verified. '+(invited.length?'Accept your invitation and sign in again.':pending?'Submitted '+date(p.access.updated)+'. Refresh to check for an invitation.':
  (declined?'Your request was declined on '+date(p.access.updated)+'. Wait 24 hours before requesting again. ':'')+
  'An administrator will see your verified email and can invite you to the team. Shared investigations stay private until you join.')+'</p>'+
  '<div class="access-buttons">'+action+button('retry','Refresh status')+'</div></div></section>'+
  (compact?'':'<div class="access-links"><a href="/settings/security">'+icon('ShieldCheck',18)+' Sign-in & two-factor authentication</a>'+
  '<a href="/settings/profile">'+icon('UserRound',18)+' Profile · '+label(p.role)+'</a></div>')
}
