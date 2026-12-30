import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {authorized,scope,adapt} from '../scripts/signals.mjs'
import input from '../graph/inputs.cjs'
import model from '../graph/model.cjs'

test('graph policy restricts both the workspace and the graph scope',()=>{
 const admin={role:'admin',scope:'local'}
 for(const role of ['admin','reviewer'])assert.ok(authorized({...admin,role},true,scope))
 for(const role of ['operator','viewer','jury',''])assert.equal(authorized({...admin,role},true,scope),false)
 assert.equal(authorized(admin,true,'unrelated'),false)
 assert.equal(authorized(admin,false,scope),false)
 assert.equal(authorized({...admin,scope:'unrelated'},true,scope),false)
 assert.equal(authorized(undefined,true,scope),false)
})
test('missing feeds cannot publish a successful read or generate evidence',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ddops-graph-test-'))
 const source=input.source(dir,adapt('test'))
 try{
  process.env.GRAPH_OBSERVER_DB=join(dir,'missing.db')
  process.env.GRAPH_AGENT_DB=join(dir,'unavailable.db')
  const {rows,sources}=source.read()
  assert.deepEqual(rows,[])
  assert.deepEqual(sources,{observer:'unavailable',langgraph:'unavailable'})
 }finally{source.close();rmSync(dir,{recursive:true,force:true})}
})
test('sanitized SQLite operations keep parent identity and verified error classification',()=>{
 const map=adapt('test')
 const event={id:7,signal:'trace',kind:'database',service:'ddops-website',trace_id:'d'.repeat(32),parent_id:'b'.repeat(16),span_id:'c'.repeat(16),operation:'sqlite.read',category:'database',observed_at:new Date().toISOString(),run:'other',message:'private-value',query:'private-value'}
 const rows=map(event)
 assert.equal(rows.length,1)
 assert.equal(rows[0].parent,event.parent_id)
 assert.equal(rows[0].db,'sqlite.read')
 const graph=model.project(map({...event,sql_code:5}).map(model.clean))
 assert.ok(graph.nodes.some(n=>n.kind==='Error'&&n.label==='5'))
 assert.ok(graph.nodes.some(n=>n.kind==='Database'))
 assert.ok(!JSON.stringify(graph).includes('private-value'))
 assert.ok(!graph.nodes.some(n=>n.kind==='Code'))
})
