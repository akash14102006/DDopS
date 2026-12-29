import {block,button,form,field,esc,row,events,label,empty,date,mailHelp} from './ui.js'
export function administration({profile,policy,admin:r}){
 if(!r||profile.role!=='admin'||!profile.mfa)return block('Administrator access required','<p>Ask your workspace administrator for access. Administration requires a verified account and two-factor authentication.</p><a href="/settings/security">Check security settings</a>')
 const list=(records,render)=>records.map(render).join('')||empty('No records for this workspace.')
 const team=list(r.team,m=>row(esc(m.name||'Workspace member'),label(m.role)+' · '+label(m.state),m.role!=='admin'&&m.state==='active'?button('remove','Remove','quiet-red','data-actor="'+esc(m.id)+'"'):''))
 return '<section id="accountOps">'+block('Team access',team+(policy.mail?'<details><summary>Invite a teammate</summary>'+form('invite',field('Email','email','email')+'<label>Role<select name="role">'+['viewer','jury','operator','reviewer'].map(x=>'<option value="'+x+'">'+label(x)+'</option>').join('')+'</select></label>','Send invitation')+'</details>':mailHelp))+
 block('Privacy reviews',list(r.requests,x=>row(label(x.kind),esc(x.note)+' · '+date(x.created),x.status==='open'?button('resolve',x.kind==='deletion'?'Erase profile':'Mark reviewed',x.kind==='deletion'?'quiet-red':'','data-id="'+esc(x.id)+'"'):label(x.status))))+
 block('Operations','<p>Web memory '+esc(r.memory_mb)+' MB · Mail worker '+(r.worker.last?date(r.worker.last):'waiting for a check')+'</p>'+
 '<details><summary>Playbook rankings</summary>'+Object.entries(r.cache).map(([k,v])=>row(label(k),typeof v==='boolean'?(v?'Enabled':'Disabled'):esc(v))).join('')+button('invalidate','Clear rankings')+'</details>'+
 [['Background jobs',r.jobs],['Investigation queue',r.queue],['Delivery failures',r.worker.breakers],['Offline evaluation',r.evaluation],['Consented events',r.funnel]].map(([title,records])=>'<details><summary>'+title+'</summary>'+list(records,x=>row(label(x.kind||x.name||x.category||x.event||x.state),Object.entries(x).filter(([k])=>!['kind','name','category','event'].includes(k)).map(([k,v])=>label(k)+' · '+(['latest','oldest','until','at'].includes(k)?date(v):typeof v==='boolean'?(v?'Enabled':'Disabled'):esc(v??'Unavailable'))).join(' · ')))+'</details>').join('')+
 '<p>Active today '+r.activity.daily+' · This week '+r.activity.weekly+' · Pending erasures '+r.erasures.pending+'</p>')+
 block('Security audit','<details><summary>Recent events</summary>'+events(r.security)+'</details>')+'</section>'
}
