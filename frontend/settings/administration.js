import {block,button,form,field,esc,row,events,label,empty,date,mailHelp} from './ui.js'
export function administration({profile,policy,admin:r}){
 if(!r||profile.role!=='admin'||!profile.mfa)return block('Administrator access required','<p>Ask your workspace administrator for access. Administration requires a verified account and two-factor authentication.</p><a href="/settings/security">Check security settings</a>')
 const list=(records,render)=>records.map(render).join('')||empty('No records for this workspace.')
 return '<section id="accountOps">'+block('Workspace administration','<div class="access-links"><a href="/admin/users">Users</a><a href="/admin/teams">Invitations & requests</a><a href="/admin/roles">Roles</a><a href="/admin/workspaces">Workspaces</a><a href="/admin/audit">Audit log</a></div>')+
 block('Privacy reviews',list(r.requests,x=>row(label(x.kind),esc(x.note)+' · '+date(x.created),x.status==='open'?button('resolve',x.kind==='deletion'?'Erase profile':'Mark reviewed',x.kind==='deletion'?'quiet-red':'','data-id="'+esc(x.id)+'"'):label(x.status))))+
 block('Operations','<p>Web memory '+esc(r.memory_mb)+' MB · Mail worker '+(r.worker.last?date(r.worker.last):'waiting for a check')+'</p>'+
 '<details><summary>Playbook rankings</summary>'+Object.entries(r.cache).map(([k,v])=>row(label(k),typeof v==='boolean'?(v?'Enabled':'Disabled'):esc(v))).join('')+button('invalidate','Clear rankings')+'</details>'+
 [['Background jobs',r.jobs],['Investigation queue',r.queue],['Delivery failures',r.worker.breakers],['Offline evaluation',r.evaluation],['Consented events',r.funnel]].map(([title,records])=>'<details><summary>'+title+'</summary>'+list(records,x=>row(label(x.kind||x.name||x.category||x.event||x.state),Object.entries(x).filter(([k])=>!['kind','name','category','event'].includes(k)).map(([k,v])=>label(k)+' · '+(['latest','oldest','until','at'].includes(k)?date(v):typeof v==='boolean'?(v?'Enabled':'Disabled'):esc(v??'Unavailable'))).join(' · ')))+'</details>').join('')+
 '<p>Active today '+r.activity.daily+' · This week '+r.activity.weekly+' · Pending erasures '+r.erasures.pending+'</p>')+
 '</section>'
}
