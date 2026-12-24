import test from 'node:test'
import assert from 'node:assert/strict'
import {inspect} from '../scripts/intake.mjs'
test('private project intake retains references and omits source material',async()=>{
 const {summary,records}=await inspect([{path:'app/main.ts',text:"import {App} from './app'; try{new App()}catch{}"},{path:'app/app.ts',text:"import '@angular/core'; export class App {}"}])
 assert.deepEqual(summary.edges,[[1,2]])
 assert.equal(summary.angular,1)
 assert.equal(summary.counts.empty_handler,1)
 assert.doesNotMatch(JSON.stringify({summary,records}),/import |main.ts|App|@angular/)
})
test('file rules keep database errors and scan mismatches separate from runtime evidence',async()=>{
 const parcel_id='isolated-unit-only'
 const {records,summary}=await inspect([{path:'unit.log',text:'SQLITE_BUSY private-value'},{path:'unit.json',text:JSON.stringify([{parcel_id,stage:'delivered',customer_status:'in_transit'}])}])
 assert.deepEqual(summary.counts,{database_lock:1,display_mismatch:1})
 assert.ok(records.every(x=>x.signal==='file'))
 assert.doesNotMatch(JSON.stringify(records),/private-value|isolated-unit-only/)
})
test('intake rejects hidden files, path escapes, binary content and oversized selections',async()=>{
 for(const path of ['app/../private.js','.env.js','node_modules/a/index.js','credentials.json'])await assert.rejects(inspect([{path,text:''}]),{status:422})
 for(const text of ['\0','a'.repeat(750001)])await assert.rejects(inspect([{path:'main.ts',text}]),{status:422})
})
