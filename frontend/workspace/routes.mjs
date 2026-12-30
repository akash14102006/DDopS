// IDs 0–12 are shared with existing DDopS actions and keyboard shortcuts.
export const paths=['delivery-overview','delivery-tracking','tracking-map','alerts','tasks','chat','skills','connectors','workspace-settings','monitoring','integrations','knowledge-graph','usage','investigations','reports','agents','workflows','memory','guardrails','models','dashboard']
export const pages=[
 ['Investigations','FolderOpen'],['Reports','FileText'],['Agents','Bot'],['Workflows','Waypoints'],
 ['Incident memory','History'],['Guardrails','ShieldCheck'],['Models','Box'],['Dashboard','LayoutDashboard']
]
export function permitted(user,index){
 if(!Number.isInteger(index)||!paths[index]||user.personalWorkspace||user.role==='jury')return false
 if([9,10,12,18].includes(index))return user.role==='admin'&&user.local
 if(index===11||index>=13)return user.local&&['admin','reviewer'].includes(user.role)
 return index>=0
}
export function route(user,path){
 const page=path.replace(/^\//,'').replace(/\/$/,'')
 const thread=/^investigations\/([a-f0-9]{32})$/.exec(page)?.[1]
 const index=thread?5:page==='plugins'?6:paths.indexOf(page)
 const home=user.local&&user.role==='admin'?20:user.local&&user.role==='reviewer'?5:0
 return {index:permitted(user,index)?index:home,thread:permitted(user,13)?thread:undefined,kind:page==='plugins'?'plugin':'skill'}
}
export function urlFor(index,kind,thread){
 if(index===5&&/^[a-f0-9]{32}$/.test(thread))return '/investigations/'+thread
 return index===6&&kind==='plugin'?'/plugins':'/'+paths[index]
}
