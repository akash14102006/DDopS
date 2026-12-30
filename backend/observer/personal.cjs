// A transport pair is bound to one already-authorized report snapshot per request.
const {McpServer}=require('@modelcontextprotocol/sdk/server/mcp.js')
const {Client}=require('@modelcontextprotocol/sdk/client/index.js')
const {InMemoryTransport}=require('@modelcontextprotocol/sdk/inMemory.js')
const filters={
 recent_logs:e=>typeof e.action==='string',
 recent_metrics:e=>Number.isFinite(e.ms),
 recent_traces:e=>Boolean(e.trace)
}
module.exports=async function readPersonal(rows,tools,limit=3){
 if(!Array.isArray(tools)||tools.length>3||tools.some(t=>typeof t!=='string'||!Object.hasOwn(filters,t)))throw Error('Unsupported private tool')
 const events=rows.flatMap(row=>JSON.parse(row.evidence)).reverse().sort((a,b)=>b.at-a.at)
 const server=new McpServer({name:'ddops-private',version:'1.0.0'})
 const client=new Client({name:'ddops-agent',version:'1.0.0'})
 for(const [name,filter] of Object.entries(filters)){
  server.registerTool(name,{description:'Read the current account investigation history',annotations:{readOnlyHint:true}},async()=>{
   const data=events.filter(filter).slice(0,limit).map(({at,action,result,ms,trace,span,level,event})=>({at,action,result,ms,trace,span,level,event}))
   return {content:[{type:'text',text:JSON.stringify(data)}]}
  })
 }
 const [a,b]=InMemoryTransport.createLinkedPair()
 try{
  await Promise.all([server.connect(a),client.connect(b)])
  const catalog=await client.listTools()
  const result={}
  for(const name of new Set(tools)){
   if(!catalog.tools.some(t=>t.name===name))throw Error('Missing tool')
   const out=await client.callTool({name,arguments:{}})
   if(out.isError)throw Error('Tool failed')
   result[name]=JSON.parse(out.content[0].text)
  }
  return result
 }finally{await Promise.allSettled([server.close(),client.close()])}
}
