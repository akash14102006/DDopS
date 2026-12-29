import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
import {RankingCache} from '../scripts/ranking-cache.mjs'
test('Only share stable rankings in the same scope and revision',async()=>{
 const cache=new RankingCache(50,2)
 let n=0
 async function load(){return {neural:true,revision:++n}}
 const batch=await Promise.all(Array.from({length:25},()=>cache.get('tenant-a','a',load)))
 assert.equal(new Set(batch.map(x=>x.revision)).size,1)
 assert.equal((await cache.get('tenant-b','a',load)).revision,2)
 assert.equal((await cache.get('tenant-a','a',load)).cached,true)
 await wait(60)
 assert.equal((await cache.get('tenant-a','a',load)).revision,3)
 await cache.get('tenant-b','b',load)
 assert.equal(cache.stats().evictions,1)
 const stale=cache.get('tenant-a','new',load)
 cache.clear()
 await stale
 assert.equal(cache.stats().entries,0)
 await assert.rejects(cache.get('tenant-a','x',()=>Promise.reject(Error('offline'))))
 assert.equal(cache.stats().active,0)
})
