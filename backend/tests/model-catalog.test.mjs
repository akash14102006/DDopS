import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog,hostedModel} from '../../frontend/model-catalog.mjs'

test('An interrupted health check cannot advertise cached inference capabilities',()=>{
 for(const sources of [undefined,{}, {companion:{}}, {companion:{status:'unavailable',groq:{configured:true}}}]){
  assert.deepEqual(catalog(sources),[])
 }
})

test('Only explicitly configured models appear in the appropriate environment',()=>{
 const keys=s=>catalog(s).map(([id])=>id)
 const sources={hosted:true,companion:{groq:{configured:false}},infra:{embeddedModel:true,provider:[hostedModel,'local','local']}}
 assert.deepEqual(keys(sources),['evidence'])
 sources.companion.groq.configured=true
 assert.deepEqual(keys(sources),[hostedModel,'evidence'])
 sources.hosted=false
 sources.companion.groq.configured=false
 assert.deepEqual(keys(sources),['embedded-qwen','local','evidence'])
})
