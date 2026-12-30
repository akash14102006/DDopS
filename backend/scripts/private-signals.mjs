import {query} from '../observer/store.cjs'
import readPersonal from '../observer/personal.cjs'

// Only server-generated request spans are eligible. No caller-provided trace lookup.
export function privateSignals(){
 const owners=new Map()
 const key=a=>a.scope+'/'+a.id
 function note(a,op,trace){
  if(!/^[a-f0-9]{32}$/.test(trace||'')||!a?.scope.startsWith('org-'))return
  const owner=key(a),items=owners.get(owner)||[]
  owners.delete(owner)
  items.unshift({op,trace,at:Date.now()})
  owners.set(owner,items.slice(0,12))
  if(owners.size>512)owners.delete(owners.keys().next().value)
 }
 async function snapshot(a){
  const events=[]
  for(const item of owners.get(key(a))||[]){
   if(item.at<Date.now()-900000)continue
   const rows=query('trace',15,12,item.trace).rows
   const span=rows.find(x=>x.kind==='http'&&x.signal==='trace')
   const log=rows.find(x=>x.kind==='http'&&x.signal==='log'&&x.span_id===span?.span_id)
   if(!span||!log)continue
   events.push({at:Date.parse(span.observed_at),trace:span.trace_id,span:span.span_id,ms:span.ms,action:item.op,result:String(span.status??span.result),level:log.level,event:log.event})
  }
  return readPersonal([{evidence:JSON.stringify(events)}],['recent_logs','recent_metrics','recent_traces'],12)
 }
 return {note,snapshot}
}
