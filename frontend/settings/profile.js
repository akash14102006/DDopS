import {esc,label,initials,field,form,block,row,mailHelp} from './ui.js'
export function profile({profile:p,policy,icon}){
 const who=p.name?.trim()||p.email.split('@')[0]
 const workspace=p.personalWorkspace?'Personal workspace':'DDopS shared workspace'
 return '<section class="st-identity"><span class="st-avatar">'+initials(p)+'</span><div><h2>'+esc(who)+'</h2><p>'+esc(p.email)+'</p></div><span class="st-verified">'+icon('ShieldCheck',16)+' Verified</span></section>'+
 block('Personal information',form('profile',field('Display name','name','text','autocomplete="name" maxlength="64" placeholder="Your name" value="'+esc(p.name)+'"'),'Save changes')+
 row('Email address',esc(p.email),p.google?'<small>Managed by Google</small>':'')+
 (p.accountId?row('Account ID',esc(p.accountId)):'')+
 (!p.google?(policy.mail?'<details><summary>Change email</summary>'+form('change-email',field('New email','email','email','autocomplete="email"'),'Send confirmation')+'</details>':mailHelp):''))+
 block('Workspace access',row(workspace,p.personalWorkspace?'Your account is verified. An invitation is required to view shared investigations.':'Your role determines which investigations you can access.','<span class="st-badge">'+label(p.role)+'</span>')+
 p.invitations.map(i=>form('join','<input type="hidden" name="scope" value="'+esc(i.scope)+'">','Join DDopS as '+i.role)).join(''))
}
