import {test} from 'node:test'
import assert from 'node:assert/strict'
import {requirePatchedNode} from '../scripts/catalyst-runtime.mjs'

test('AppSail requires a patched stable Node 24 runtime',()=>{
 for(const version of ['22.23.4','24.15.0','24.22.0','24.22.1-rc.1','24.23','25.0.0',undefined]){
  assert.throws(()=>requirePatchedNode(version),/patched AppSail/)
 }
 for(const version of ['24.22.1','24.22.2','24.24.0'])requirePatchedNode(version)
})
