import {esc} from '../settings/ui.js'
import {pages,permitted} from './routes.mjs'

export function enhanceShell({me,view,desk,icon,btn,kind}){
 const rail=document.querySelector('#rail')
 const bar=document.querySelector('#bar')
 const tray=rail.querySelector('.trayScroll')
 const admin=me.account&&me.role==='admin'
 const toggle=rail.querySelector('.trayTop')
 if(me.account&&!me.personalWorkspace){
  const text=toggle.firstChild
  const selector=document.createElement('select')
  selector.setAttribute('aria-label','Workspace')
  selector.className='ws-choose'
  selector.innerHTML='<option value="/">DDopS shared</option><option value="/settings/profile">Personal account</option>'
  selector.onchange=()=>location.assign(selector.value)
  text.replaceWith(selector)
 }
 const nav=(i,title,ic)=>btn('nav:'+i,title,ic,i===view?'chosen':'')
 tray.insertAdjacentHTML('afterbegin',nav(20,'Dashboard','LayoutDashboard'))
 const ai=pages.slice(1,7).map(([title,ic],j)=>(me.personalWorkspace?j!==4:permitted(me,j+14))?nav(j+14,title,ic):'').join('')
 const section='<div class="ws-group">AI management</div>'+ai+
  btn('kind:skill','Skills','BookOpen',view===6&&kind==='skill'?'chosen':'')+
  btn('kind:plugin','Plugins','Plug',view===6&&kind==='plugin'?'chosen':'')+
  (admin?'<div class="ws-group">Administration</div><a class="ws-admin" href="/admin/users">'+icon('Users',18)+'Users & access</a>':'')
 const recent=tray.querySelector('.recent')
 if(recent)recent.insertAdjacentHTML('beforebegin',section)
 else tray.insertAdjacentHTML('beforeend',section)
 for(const chosen of rail.querySelectorAll('.chosen'))chosen.setAttribute('aria-current','page')
 const name=bar.querySelector('.barName')
 name.insertAdjacentHTML('afterbegin','<a class="ws-crumb" href="/dashboard">DDopS</a><span class="ws-crumb" aria-hidden="true">/</span>')
 bar.insertAdjacentHTML('beforeend','<a class="ws-alert" href="'+(me.personalWorkspace?'/settings/notifications':'/alerts')+'" aria-label="Notifications">'+icon('Bell',18)+(desk.open>0?'<b>'+esc(desk.open)+'</b>':'')+'</a>'+
  (me.account?'<details class="ws-user"><summary aria-label="Account menu">'+icon('UserRound',17)+'</summary><nav><strong>'+esc(me.role==='reviewer'?'Investigator':me.role==='admin'?'Administrator':'Member')+'</strong><a href="/settings/profile">Profile</a><a href="/settings/security">Security</a><a href="/settings/notifications">Notifications</a><button data-a="exitWorkspace">Sign out</button></nav></details>':''))
}
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'){
  const open=document.querySelector('.ws-user[open]')
  if(open){open.open=false;open.querySelector('summary').focus()}
 }
})
document.addEventListener('click',e=>{
 const open=document.querySelector('.ws-user[open]')
 if(open&&!open.contains(e.target))open.open=false
})
