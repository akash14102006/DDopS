import {esc,date} from '../settings/ui.js'

const links={'/dashboard':'Dashboard','/chat':'Agent','/investigations':'Investigations','/knowledge-graph':'Knowledge graph','/reports':'Reports'}
export async function workspace(root,api,agentPanel){
 const path=location.pathname
 const view=links[path]||'Dashboard'
 const heading=root.closest('.personal-body').querySelector('h1')
 heading.textContent=view==='Dashboard'?'Agent workspace':view
 document.title=heading.textContent+' · DDopS AI'
 root.innerHTML='<nav class="pa-links" aria-label="Personal tools">'+Object.entries(links).map(([url,name])=>
  '<a href="'+url+'" '+(path===url?'aria-current="page"':'')+'>'+name+'</a>').join('')+'</nav><section id="private-agent"></section>'
 const body=root.querySelector('section')
 if(view==='Dashboard'||view==='Agent')return agentPanel(body,api)
 body.textContent='Loading…'
 try{
  const {reports}=await api('personal-history',{})
  if(!reports.length){
   body.innerHTML='No personal investigations yet. <a href="/chat">Open agent</a>'
   return
  }
  body.replaceChildren()
  for(const [i,r] of reports.entries()){
   const card=document.createElement('details')
   card.open=i===0
   const events=JSON.parse(r.evidence)
   card.innerHTML='<summary>'+esc(date(r.created))+' · '+esc(r.model)+' · '+esc(r.tokens??'Unknown')+' tokens</summary>'
   if(view==='Knowledge graph'){
    card.innerHTML+='<ul class="pa-tree"><li>Investigation · '+esc(date(r.created))+'<ul>'+events.map(e=>
     '<li>'+esc(date(e.at))+' · '+esc(e.action.replaceAll('_',' '))+' → '+esc(e.result==='ok'?'Successful':e.result)+'</li>').join('')+'</ul></li></ul>'
   }else{
    const answer=document.createElement('p')
    answer.textContent=r.answer
    card.append(answer)
    if(view==='Reports'){
     const download=document.createElement('button')
     download.textContent='Download report'
     download.onclick=()=>{
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}))
      a.download='investigation-'+r.id+'.json'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),1000)
     }
     card.append(download)
    }
   }
   body.append(card)
  }
 }catch{body.innerHTML='History unavailable. <a href="'+path+'">Retry</a>'}
}
