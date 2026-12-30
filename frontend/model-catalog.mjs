export const hostedModel='groq/openai/gpt-oss-20b'

// Only a worker health response can establish inference capabilities.
export function catalog(sources){
 if(sources?.personal)return sources.ready?[[hostedModel,'Groq · 20B']]:[]
 const worker=sources?.companion
 if(!worker||worker.status==='unavailable'||!worker.groq)return []
 const choices=new Map()
 if(worker.groq.configured===true)choices.set(hostedModel,'Groq · 20B')
 if(sources.hosted===false){
  if(sources.infra?.embeddedModel)choices.set('embedded-qwen','Qwen 2.5')
  for(const name of sources.infra?.provider||[]){
   if(typeof name==='string'&&name&&!['embedded-qwen','evidence',hostedModel].includes(name))choices.set(name,name)
  }
 }
 choices.set('evidence','Evidence only')
 return [...choices]
}
