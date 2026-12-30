import {block,button,form,field,row,date,esc,label,empty,mailHelp,events} from './ui.js'

const roles={viewer:'Viewer',jury:'Jury',operator:'Operator',reviewer:'Investigator'}
function rolePicker(){
 return '<label>Role<select name="role">'+Object.entries(roles).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label>'
}
export function teamPage({profile:p,policy,admin:r},page){
 if(!r||p.role!=='admin'||!p.mfa)return block('Administrator access required','<p>Sign in as a workspace administrator with two-factor authentication.</p>')
 const list=(rows,render)=>rows.map(render).join('')||empty('No entries yet.')
 const members=()=>block('Workspace members',list(r.team,x=>row(esc(x.name||'Workspace member'),(roles[x.role]||label(x.role))+' · '+label(x.state),x.role!=='admin'&&x.state==='active'?button('remove','Remove','quiet-red','data-actor="'+esc(x.id)+'"'):'')))
 if(page==='users')return members()
 if(page==='audit')return block('Security events',events(r.security))
 if(page==='workspaces')return block('Current workspace',row('DDopS','Shared operations · '+r.team.length+' listed members','<a href="/dashboard">Open dashboard</a>'))
 if(page==='roles')return block('Access by role',list(Object.entries({...roles,admin:'Administrator'}),([role,title])=>row(title,{
  viewer:'View shared delivery information after invitation.',
  jury:'View automated investigation times and status only.',
  operator:'View deliveries and create operational tasks.',
  reviewer:'Investigate evidence and review proposed actions.',
  admin:'Manage membership, integrations and usage. MFA required.'
 }[role],esc(r.team.filter(x=>x.role===role&&x.state==='active').length)+' active')))
 return block('Access requests',list(r.access,x=>'<div class="team-request">'+row(esc(x.email),date(x.requested))+
  (policy.mail?form('approve-access','<input type="hidden" name="actor" value="'+esc(x.id)+'">'+rolePicker(),'Send invitation'):mailHelp)+
  button('decline-access','Decline','quiet-red','data-actor="'+esc(x.id)+'"')+'</div>'))+
  block('Invite a teammate',policy.mail?form('invite',field('Email','email','email')+rolePicker(),'Send invitation'):mailHelp)
}
export const teamRoutes={users:'Users',teams:'Team invitations',roles:'Roles',workspaces:'Workspaces',audit:'Audit log'}
