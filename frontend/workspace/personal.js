import {workspace} from './private-history.js'
import {agentPanel} from './agent-panel.js'
import {bindActions} from '../settings/actions.js'
import {button,esc,date} from '../settings/ui.js'

// Only account-scoped information. Never load shared investigations for a private Viewer.
export async function personalDashboard(ctx){
 const root=document.querySelector('#main')
 const {cube,icon,api}=ctx
 document.body.classList.remove('juryGate')
 document.body.classList.add('settingsView')
 document.title='Agent workspace · DDopS AI'
 if(!['/chat','/reports','/knowledge-graph','/investigations'].includes(location.pathname))history.replaceState(null,'','/dashboard')
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 window.addEventListener('pagehide',()=>root.replaceChildren(),{once:true})
 root.innerHTML='<div class="st-shell personal-home">'+
  '<header><div class="st-brand">'+cube+' DDopS AI</div><nav aria-label="Workspace">'+
  '<a href="/settings/profile">'+icon('Settings',17)+' Settings</a>'+button('logout','Sign out')+'</nav></header>'+
  '<div class="personal-body"><div class="personal-title"><div><small>PERSONAL WORKSPACE</small><h1>Agent workspace</h1></div>'+
  '<div id="st-user"></div></div><div id="st-status" role="status"></div><div id="personal-content"></div></div>'+
  '<dialog id="st-dialog" aria-labelledby="st-question"></dialog></div>'
 const body=root.querySelector('#personal-content')
 const shortcut=(slug,symbol,title,detail)=>'<a href="/settings/'+slug+'">'+icon(symbol,21)+
  '<div><strong>'+title+'</strong><p>'+detail+'</p></div>'+icon('ChevronRight',16)+'</a>'
 async function paint(refresh=false){
  if(refresh)ctx.profile=await api('me')
  const p=ctx.profile
  if(!p.personalWorkspace)return location.replace('/')
  root.querySelector('#st-user').innerHTML='<strong>'+esc(p.name||p.email)+'</strong><span>Signed in</span>'
  const login=p.events.find(e=>e.action==='login'&&e.result==='ok')
  body.innerHTML='<div class="pa-root"></div>'+'<div class="personal-tools">'+
   shortcut('security','ShieldCheck','Sign-in security',p.mfa?'Two-factor authentication enabled':p.google&&!p.password?'Google sign-in · Set up security':'Manage password and authenticator')+
   shortcut('sessions','Monitor','Active sessions',p.sessions.length+' active · Review devices')+
   shortcut('activity','History','Last sign-in',date(login?.at))+'</div>'
  await workspace(body.querySelector(".pa-root"),api,agentPanel)
 }
 bindActions(root,ctx,paint)
 await paint()
}
