// Cache only rankings over fixed local playbook labels. No live verdicts or report text.
export class RankingCache {
 constructor(ttl=60000,limit=128){
  this.ttl=ttl
  this.limit=limit
  this.values=new Map()
  this.flights=new Map()
  this.epoch=0
  this.counts={hits:0,misses:0,expired:0,evictions:0,joined:0,invalidations:0}
 }
 clear(){
  this.epoch++
  this.values.clear()
  this.flights.clear()
  this.counts.invalidations++
 }
 stats(){return {...this.counts,ttl_ms:this.ttl,entries:this.values.size,active:this.flights.size}}
 async get(scope,query,load){
  const key=JSON.stringify([scope,query])
  const hit=this.values.get(key)
  if(hit&&hit.until>Date.now()){
   this.counts.hits++
   return {...hit.value,tokens:0,cached:true}
  }
  if(hit){this.values.delete(key);this.counts.expired++}
  if(this.flights.has(key)){
   this.counts.joined++
   return {...await this.flights.get(key),tokens:0,shared:true}
  }
  const epoch=this.epoch
  this.counts.misses++
  if(this.flights.size>=8)throw Error('Ranking queue full')
  const task=Promise.resolve().then(load)
  this.flights.set(key,task)
  try{
   const value=await task
   if(epoch===this.epoch&&value?.neural){
    if(this.values.size>=this.limit){
     this.counts.evictions++
     this.values.delete(this.values.keys().next().value)
    }
    this.values.set(key,{value:{...value},until:Date.now()+this.ttl})
   }
   return value
  }finally{if(this.flights.get(key)===task)this.flights.delete(key)}
 }
}
export const rankings=new RankingCache()
