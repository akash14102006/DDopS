import {readFileSync,appendFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const config=new URL('../.codex/config.toml',import.meta.url)
const entry=fileURLToPath(new URL('../observer/mcp.cjs',import.meta.url))
const quoted=s=>JSON.stringify(s.replaceAll('\\','/'))
let existing=''
try{existing=readFileSync(config,'utf8')}catch(e){if(e.code!=='ENOENT')throw e}
if(/^[^#\n]*observer/m.test(existing)){
 console.log('Existing observer configuration preserved.')
}else{
 mkdirSync(new URL('.',config),{recursive:true})
 appendFileSync(config,'\n[mcp_servers.ddops-observer]\ncommand = '+quoted(process.execPath)+'\nargs = ['+quoted(entry)+']\nenabled_tools = ["recent_metrics", "recent_traces", "recent_logs", "trace_evidence"]\ntool_timeout_sec = 6\n')
 console.log('Registered project-local observer.')
}
