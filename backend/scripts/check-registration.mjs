// Discovery and a real tools/list exchange. Never run a binary chosen by project configuration.
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const require=createRequire(new URL('../observer/package.json',import.meta.url))
const {Client}=require('@modelcontextprotocol/sdk/client/index.js')
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js')
const config=JSON.parse(execFileSync('codex',['mcp','get','observer','--json'],{encoding:'utf8',timeout:8000}))
const file=resolve('observer/mcp.cjs')
const expected=['recent_logs','recent_metrics','recent_traces','trace_evidence']
assert(config.enabled)
assert.equal(config.transport.type,'stdio')
assert.equal(resolve(config.transport.command),resolve(process.execPath))
assert.deepEqual(config.transport.args.map(x=>resolve(x)),[file])
assert.deepEqual(config.enabled_tools.sort(),expected)
const client=new Client({name:'ddops-registration-check',version:'1.0.0'})
try{
 await client.connect(new StdioClientTransport({command:process.execPath,args:[file]}),{timeout:6000})
 const {tools}=await client.listTools({},{timeout:4000})
 assert.deepEqual(tools.map(x=>x.name).sort(),expected)
 assert(tools.every(t=>t.annotations.readOnlyHint&&!t.annotations.destructiveHint))
 console.log('Codex registration matches the local executable and all four read-only tools.')
}finally{await client.close()}
