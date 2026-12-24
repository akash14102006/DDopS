import {onLog,query} from '../observer/store.cjs'

// Read only schema-validated records that have already been committed by the OTel exporter.
// A bounded snapshot also catches up after an SSE disconnect or a slow tab.
const streams=new Map()
const encode=new TextEncoder()
export function streamLogs(run,signal,valid){
 if(streams.size>=32)return new Response('Log stream limit reached',{status:429,headers:{'Retry-After':'10'}})
 let close
 const body=new ReadableStream({
  start(controller){
   let timer,heartbeat,closed=false,last=''
   function flush(){
    timer=null
    if(closed)return
    try{
     if(!valid()||signal.aborted)return close()
     if(controller.desiredSize<=0)return
     const {rows}=query('log',15,100,null,{service:'ddops-website',run})
     const key=rows[0]?.id+'-'+rows.length+'-'+rows.at(-1)?.id
     const data=JSON.stringify({at:Date.now(),rows:key===last?undefined:rows})
     controller.enqueue(encode.encode('data: '+data+'\n\n'))
     last=key
    }catch(e){close()}
   }
   const unsubscribe=onLog(()=>{if(!closed&&!timer)timer=setTimeout(flush,180)})
   close=()=>{
    if(closed)return
    closed=true;streams.delete(controller);unsubscribe()
    clearTimeout(timer);clearInterval(heartbeat)
    signal.removeEventListener('abort',close)
    try{controller.close()}catch{}
   }
   streams.set(controller,close)
   signal.addEventListener('abort',close,{once:true})
   heartbeat=setInterval(()=>{if(!timer)flush()},5000)
   flush()
  },
  cancel(){close?.()}
 })
 return new Response(body,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'}})
}
