import {Annotation,StateGraph,START,END} from '@langchain/langgraph'
import {check} from './credentials.mjs'
const types={log:/error|warn|exception|failed/i,metric:/\d+\s*(ms|%|s\b|mb|gb|rps)|latency/i,trace:/trace|span|request.id/i,sql:/sql|database|postgres|deadlock/i,api:/http|api|[45]\d\d\b/i,code:/\.\w+:\d+|stack|function/i,delivery:/delivery|shipment/i}
export function prepare(question,{agent='auto',evidence='',skill='',account=false}={}){
 check(['auto','judge',...Object.keys(types)].includes(agent)&&typeof evidence==='string'&&typeof skill==='string','Invalid review.',422)
 check(Buffer.byteLength(evidence)<=2400&&Buffer.byteLength(skill)<=480,'Choose a smaller excerpt (2,400 bytes) or shorter skill (480 bytes).',422)
 const raw=[question,evidence,skill].join('\n')
 check(!/gsk_|bearer\s|(?:password|secret|token|cookie|authorization|api[_-]?key)\s*[:=]|@|https?:\/\/|-----BEGIN|postgres(?:ql)?:\/\/|[\w-]{46,}/i.test(raw),'Remove credentials, addresses and links.',422)
 return {question,evidence,skill,agent,account:account===true}
}
// All state belongs to this invocation. Never read the shared observer.
export async function investigate(input,infer,events,progress=()=>{}){
 const schema=Annotation.Root({signals:Annotation(),answer:Annotation()})
 const graph=new StateGraph(schema)
 const add=(name,fn)=>graph.addNode(name,async state=>{
  const start=Date.now()
  const result=await fn(state)
  const completed={action:name,result:'ok',at:Date.now(),ms:Date.now()-start}
  events.push(completed);progress(completed)
  return result
 })
 const lines=(input.evidence||input.question).split(/\r?\n/).filter(Boolean)
 add('intake',()=>({signals:{}}))
 let previous='intake'
 graph.addEdge(START,previous)
 for(const [name,re] of Object.entries(types)){
  const hits=lines.filter(line=>re.test(line))
  if(!hits.length&&input.agent!==name)continue
  add(name,({signals})=>{
   events.push({at:Date.now(),action:name+'_matches',result:String(hits.length)})
   return {signals:{...signals,[name]:hits.length}}
  })
  graph.addEdge(previous,name)
  previous=name
 }
 add('diagnosis',async ({signals})=>({answer:await infer(signals)}))
 add('review',({answer})=>{
  check(typeof answer==='string'&&answer.trim(),'No answer received.',502)
  return {answer:answer.trim()}
 })
 graph.addEdge(previous,'diagnosis').addEdge('diagnosis','review').addEdge('review',END)
 return (await graph.compile().invoke({signals:{}})).answer
}
