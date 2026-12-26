const allowed=['recent_logs','recent_traces','recent_metrics']
function invalid(message){throw Object.assign(Error(message),{status:422})}

export function extensions({skill,plugin},question,model,validText){
 const names={}
 let prompt=question
 if(skill!==undefined){
  if(model==='evidence')invalid('Choose a language model to use a skill.')
  if(typeof skill!=='string'||skill.length>4096)invalid('Choose a short Markdown skill.')
  const text=skill.trim().replaceAll('\r','')
  const front=text.match(/^---\n([\s\S]*?)\n---\n/)
  const body=text.slice(front?.[0].length||0).trim()
  const title=front?.[1].match(/^name:\s*(.+)$/m)?.[1]?.trim()||body.match(/^# (.+)/)?.[1]?.trim()
  const guidance=body.replace(/^# .+\n?/,'').trim()
  if(!title||title.length>60||!validText(title)||!validText(guidance)||(!front&&text.startsWith('---')))invalid('Add a Markdown heading and plain instructions without links or secrets.')
  prompt=question+'\nReview focus: '+guidance
  if(prompt.length>400)invalid('Shorten the question or skill. Together they can use up to 385 characters.')
  names.skill=title
 }
 if(plugin!==undefined){
  if(typeof plugin?.name!=='string'||!validText(plugin.name)||plugin.name.length>60||
     Object.keys(plugin).some(k=>!['name','tools'].includes(k))||!Array.isArray(plugin.tools)||
     !plugin.tools.length||plugin.tools.length>allowed.length||new Set(plugin.tools).size!==plugin.tools.length||
     plugin.tools.some(t=>!allowed.includes(t)))invalid('Use a plugin name and a unique list of supported MCP tools.')
  names.plugin=plugin.name.trim()
 }
 return {prompt,names}
}

export async function readPlugin(read,tools,run,minutes){
 const records=[],counts={}
 for(const tool of tools){
  let rows
  try{rows=await read(tool,{service:'ddops-website',run,minutes,limit:8})}
  catch{throw Object.assign(Error('MCP could not read '+tool+'. Retry when connected.'),{status:503})}
  counts[tool]=rows.length
  records.push(...rows)
 }
 return {records,counts}
}

// Called synchronously before inserting the run into the local SQLite queue.
export function juryLimit(one,actor,model,now=Date.now()){
 const count=(ms,own,ai)=>one("SELECT count(*) n FROM ai_runs WHERE created>=? AND "+(own?'actor=?':"actor LIKE 'guest-%'")+
  (ai?" AND json_extract(payload,'$.data.sources.model')=?":''),now-ms,...own?[actor]:[],...ai?[model]:[]).n
 if(count(60000,true,false)>=3||count(60000,false,false)>=12)return 'Jury request limit reached. Retry in a minute.'
 if(model==='evidence')return
 const hours=3600000
 if(count(5*hours,true,true)>=8||count(5*hours,false,true)>=16)return 'Five-hour jury AI limit reached. Evidence only is available.'
 if(count(24*hours,false,true)>=36)return 'Daily jury AI limit reached. Evidence only is available.'
}
