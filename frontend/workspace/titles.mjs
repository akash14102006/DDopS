// Use the operation only when an observed attempt links it to this exact trace.
export function investigationTitles(runs,cases){
 const byTrace=new Map()
 for(const c of cases||[])for(const attempt of c.items||[]){
  if(attempt.trace&&c.operation)byTrace.set(attempt.trace,c.operation)
 }
 return runs.map(r=>{
  if(r.title||r.kind!=='auto'||!/^[a-f0-9]{32}$/.test(r.target))return r
  const operation=byTrace.get(r.target)||'Website investigation'
  return {...r,displayTitle:operation+' · Trace '+r.target.slice(0,8)}
 })
}
