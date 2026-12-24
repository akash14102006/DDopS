import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {serve} from '../dist/server/index.js'
const request=path=>serve(new Request('http://127.0.0.1:8787'+path),{},null)
test('All eleven motion assets are local and match the supplied images and animation data',async()=>{
 for(const name of ['courier','handoff','sign-in','verified','connections','investigate','tracking','importing','saved','thinking','code-review']){
  const image=['handoff','courier'].includes(name)
  const path='/ddops-motion/assets/'+name+(image?'.webp':'.json')
  const r=await request(path)
  assert.equal(r.status,200)
  assert.equal(r.headers.get('X-Content-Type-Options'),'nosniff')
  assert.equal(r.headers.get('Content-Type'),image?'image/webp':'application/json; charset=utf-8')
  const source=await readFile('../frontend/public'+path)
  if(image)assert.deepEqual(Buffer.from(await r.arrayBuffer()),source)
  else{
   const animation=await r.json()
   assert.deepEqual(animation,JSON.parse(source))
   assert.ok(animation.op>animation.ip&&animation.fr>0)
   for(const a of animation.assets||[])if(a.p)assert.match(a.p,/^data:image\//)
  }
 }
})
test('The gallery, secrets and unlisted files are outside the motion asset manifest',async()=>{
 const site=await request('/')
 const html=await site.text()
 assert.equal(html.match(/<script /g)?.length,1)
 assert.match(site.headers.get('content-security-policy'),/script-src 'self'; connect-src 'self'/)
 for(const path of ['/ddops-motion/DDopS_Preview.html','/ddops-motion/assets/unknown.json','/data/sign-in.txt','/api/ops/overview']){
  const r=await request(path)
  assert.ok([401,403,404].includes(r.status),path+' '+r.status)
 }
})

