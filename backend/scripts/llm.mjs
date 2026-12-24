// Only the authenticated host may resolve a ledger ID. No client-supplied evidence.
export function failureSource(row){
 const at=new Date(row.at*1000).toISOString()
 const base={service:'ddops-llm',observed_at:at,group:'groq.'+row.role,run:row.run||row.id}
 if(row.http)base.status=row.http
 if(row.trace&&row.span)Object.assign(base,{trace_id:row.trace,span_id:row.span})
 const records=[{...base,id:row.id,signal:'log',event:row.status,level:'ERROR'}]
 if(base.span_id&&row.latency!=null)records.push({...base,signal:'trace',id:row.span,ms:row.latency,method:'POST',result:row.status})
 for(const field of ['latency','prompt','completion']){
  if(row[field]!=null)records.push({service:base.service,observed_at:at,id:row.id+'-'+field,signal:'metric',
    run:base.run,metric:'llm.'+field,total:row[field],result:row.status})
 }
 return {records,metadata:{id:row.id,agent:row.role,model:row.model,vendor:row.vendor,http:row.http,error:row.error,status:row.status,trace:row.trace}}
}
export function liveLedger(client,signal,valid){
 let timer,done=false
 function stop(){done=true;clearTimeout(timer)}
 return new Response(new ReadableStream({
  start(controller){
   if(process.env.DDOPS_CATALYST==='1')controller.enqueue(new TextEncoder().encode(':'+ ' '.repeat(8192)+'\n\n'))
   let version='',seq=0
   async function poll(){
    if(done||signal.aborted)return
    try{
     if(!valid()){stop();controller.close();return}
     const change=JSON.stringify(await client.llm({version:true}))
     if(done)return
     controller.enqueue(new TextEncoder().encode((version===change?'event: tick\n':'')+'data: '+change+'\n\n'))
     version=change
     if(++seq>=30){stop();controller.close();return}
     timer=setTimeout(poll,3000)
    }catch(err){if(!done)controller.error(err);stop()}
   }
   signal.addEventListener('abort',stop,{once:true})
   poll()
  },cancel:stop
 }),{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'}})
}
