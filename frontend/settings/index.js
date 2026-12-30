import {access} from './access.js'
import {teamRoutes,teamPage} from './team.js'
import {profile} from './profile.js'
import {security} from './security.js'
import {sessions} from './sessions.js'
import {privacy} from './privacy.js'
import {activity} from './activity.js'
import {notifications} from './notifications.js'
import {legal} from './legal.js'
import {administration} from './administration.js'
import {danger} from './danger-zone.js'
import {esc,label,initials,button} from './ui.js'
import {bindActions} from './actions.js'

const pages=[
 ['profile','Profile','UserRound','Manage your identity and workspace access.',profile],
 ['security','Security','ShieldCheck','Manage sign-in and two-factor authentication.',security],
 ['sessions','Sessions','PanelLeft','Review devices signed in to your account.',sessions],
 ['privacy','Privacy','LockKeyhole','Control sharing and request a copy of your data.',privacy],
 ['activity','Activity','Activity','Review sign-ins and changes to your account.',activity],
 ['notifications','Notifications','Bell','Choose which account alerts reach your inbox.',notifications],
 ['legal','Legal','FileText','Read the policies that apply to your account.',legal],
 ['administration','Administration','Users','Manage access and review workspace operations.',administration],
 ['danger-zone','Danger zone','Trash2','Permanent changes to your account.',danger]
]

export async function settings(ctx){
 const root=document.querySelector('#main')
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 window.addEventListener('pagehide',()=>root.replaceChildren(),{once:true})
 const {icon,api,cube}=ctx
 const key=location.pathname.split('/')[2]
 const team=location.pathname.startsWith('/admin/')&&Object.hasOwn(teamRoutes,key)
 const isAccess=ctx.profile.personalWorkspace&&!location.pathname.startsWith('/settings')
 const [slug,title,,hint,render]=isAccess?['access','Workspace access','','',access]:
  team?[key,teamRoutes[key],'','DDopS shared workspace',ctx=>teamPage(ctx,key)]:pages.find(([s])=>key===s)||pages[0]
 const url=isAccess?'/access':(team?'/admin/':'/settings/')+slug
 if(location.pathname!==url||location.hash)history.replaceState(null,'',url)
 document.title=title+' · Settings · DDopS AI'
 document.body.classList.remove('juryGate')
 document.body.classList.add('settingsView')
 const privileged=()=>ctx.profile.role==='admin'&&ctx.profile.mfa
 const more=privileged()?'<h3>Administration</h3>'+Object.entries(teamRoutes).map(([key,name],i)=>'<a href="/admin/'+key+'" '+(slug===key?'aria-current="page"':'')+'>'+icon(['Users','UserRound','ShieldCheck','Layers','Activity'][i],18)+name+'</a>').join(''):''
 const links=(ctx.profile.personalWorkspace?'<a href="/access" '+(isAccess?'aria-current="page"':'')+'>'+icon('Users',18)+'Workspace access</a>':'')+pages.map(([s,t,i],index)=>{
  if(s==='administration'&&!privileged())return ''
  const group=({0:'Account',5:'Preferences',7:'Workspace'})[index]
  return (group?'<h3>'+group+'</h3>':'')+'<a href="/settings/'+s+'" class="st-'+s+'" '+(slug===s?'aria-current="page"':'')+'>'+icon(i,18)+t+'</a>'
 }).join('')
 const back=isAccess?'':ctx.profile.personalWorkspace?'<a href="/access">Workspace access</a>':'<a href="/">Back to workspace '+icon('ArrowUpRight',15)+'</a>'
 root.innerHTML='<div class="st-shell"><aside class="st-side"><div class="st-brand">'+cube+'DDopS AI<button aria-controls="st-nav" aria-expanded="false" id="st-toggle">Settings '+icon('ChevronDown',16)+'</button></div>'+
 '<nav id="st-nav" aria-label="Settings">'+links+more+'</nav><div id="st-user"></div></aside>'+
 '<div class="st-content"><header class="st-bar"><div><a href="/settings/profile">Settings</a>'+icon('ChevronRight',15)+'<strong>'+title+'</strong></div><div>'+back+'</div></header>'+
 '<div class="st-wrap"><h1>'+title+'</h1><p class="st-hint">'+hint+'</p><div id="st-status" role="status"></div><div id="st-body"></div></div></div>'+
 '<dialog id="st-dialog" aria-labelledby="st-question"></dialog></div>'
 const get=id=>root.querySelector('#st-'+id)
 const menu=get('toggle')
 function toggle(open){
  menu.setAttribute('aria-expanded',String(open))
  get('nav').classList.toggle('open',open)
 }
 menu.onclick=()=>toggle(menu.getAttribute('aria-expanded')!=='true')
 root.onkeydown=e=>{if(e.key==='Escape'&&menu.getAttribute('aria-expanded')==='true'&&!get('dialog')?.open){toggle(false);menu.focus()}}
 const body=get('body')
 async function paint(reload=false){
  body.innerHTML='<p role="status">Loading '+title.toLowerCase()+'…</p>'
  delete body.dataset.settingsReady
  try{
   if(reload)ctx.profile=await api('me')
   const p=ctx.profile
   get('user').innerHTML='<span class="st-avatar">'+initials(p)+'</span><div><strong>'+esc(p.name||p.email)+'</strong><small>'+label(p.role)+'</small></div>'+button('logout','Sign out')
   if((slug==='administration'||team)&&privileged())ctx.admin=await api('operations')
   body.innerHTML=render(ctx)
   body.dataset.settingsReady=slug
  }catch(e){
   body.innerHTML='<p role="alert">'+esc(e.message)+'</p>'+button('retry','Reload settings')
  }
 }
 bindActions(root,ctx,paint)
 await paint()
 if(slug==='administration'&&privileged()){
  let polling=false
  setInterval(async()=>{
   if(document.hidden||polling||get('dialog').open||!body.querySelector('#accountOps')||body.querySelector('details[open]')||body.contains(document.activeElement))return
   polling=true
   const current=body.firstElementChild
   try{
    const admin=await api('operations')
    if(body.firstElementChild===current&&!body.querySelector('details[open]')&&!body.contains(document.activeElement)&&!get('dialog').open)body.innerHTML=render({...ctx,admin})
   }catch{if(body.firstElementChild===current)body.innerHTML='<p role="alert">Operations unavailable.</p>'+button('retry','Reload settings')}
   finally{polling=false}
  },30000)
 }
}
