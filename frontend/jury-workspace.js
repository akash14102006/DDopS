import {date} from './settings/ui.js'

const labels={complete:'Completed',evidence_only:'Evidence collected',failed:'Failed',
 awaiting_review:'Awaiting review',approve:'Approved',reject:'Rejected',send_back:'Returned',cancelled:'Cancelled'}

export async function juryWorkspace({api,icon,esc}){
 document.title='Jury review · DDopS AI'
 document.body.classList.add('settingsView')
 const root=document.querySelector('#main')
 root.innerHTML='<section class="jury-review"><header><strong>'+icon('ShieldCheck')+
  ' DDopS AI · Jury</strong><a href="/settings/profile">My account</a></header>'+
  '<p class="jr-mode">READ ONLY</p><h1>Investigation activity</h1>'+
  '<p>Latest automated investigations. Private evidence stays in the workspace.</p>'+
  '<div class="jr-tools"><span role="status"></span><button type="button">'+icon('RefreshCw',16)+
  ' Refresh</button></div><section class="jr-results" aria-label="Automatic investigations"></section></section>'
 const list=root.querySelector('.jr-results'),status=root.querySelector('[role=status]'),refresh=root.querySelector('button')
 let loading=false
 async function read(){
  if(loading)return
  loading=refresh.disabled=true
  status.textContent='Checking activity…'
  try{
   const {records}=await api('account/jury')
   list.innerHTML=records.map(r=>'<article><time>'+esc(date(r.created))+'</time><b>'+esc(labels[r.state])+'</b></article>').join('')||
    '<p>No automated investigations to review.</p>'
   status.textContent='Updated '+new Date().toLocaleTimeString()
  }catch{
   list.replaceChildren()
   status.textContent='Access unavailable. Check your invitation or sign in again.'
  }finally{loading=refresh.disabled=false}
 }
 refresh.onclick=read
 const timer=setInterval(()=>{if(!document.hidden)read()},60000)
 window.addEventListener('pagehide',()=>{clearInterval(timer);root.replaceChildren()},{once:true})
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 await read()
}
