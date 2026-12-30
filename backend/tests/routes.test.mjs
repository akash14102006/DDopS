import {createHash} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import {paths,permitted,route,urlFor} from '../../frontend/workspace/routes.mjs'
import {serve} from '../dist/server/index.js'
import {investigationTitles} from '../../frontend/workspace/titles.mjs'
test('Automatic investigations use only linked trace operations and respect renamed titles',()=>{
 const target='a'.repeat(32),run={kind:'auto',target,question:'Inspect'}
 const rows=investigationTitles([run,{...run,title:'Pinned'}, {...run,kind:'manual'}, {...run,target:'b'.repeat(32)}],
  [{operation:'api.me',items:[{trace:target}]}])
 assert.equal(rows[0].displayTitle,'api.me · Trace aaaaaaaa')
 assert.equal(rows[1].displayTitle,undefined)
 assert.equal(rows[2].displayTitle,undefined)
 assert.equal(rows[3].displayTitle,'Website investigation · Trace bbbbbbbb')
 assert.equal(run.displayTitle,undefined)
})
test('Served client digest matches the sign-in shell and deep links',async()=>{
 const get=path=>serve(new Request('https://localhost'+path),{},null)
 const asset=await get('/app.js')
 const expected=createHash('sha256').update(await asset.text()).digest('hex')
 for(const response of [asset,await get('/'),await get('/settings/security'),await get('/dashboard')]){
  assert.equal(response.headers.get('X-DDopS-Client-SHA256'),expected)
  assert.equal(response.headers.get('Cache-Control'),'no-store, no-transform')
 }
})
const admin={role:'admin',local:true}
const investigator={...admin,role:'reviewer'}
test('Workspace start page and deep links respect the authenticated role',()=>{
 assert.equal(route(admin,'/').index,20)
 assert.equal(route(investigator,'/').index,13)
 assert.equal(route(investigator,'/usage').index,13)
 assert.equal(route({role:'operator',local:true},'/chat').index,5)
 assert.equal(route(admin,'/plugins').kind,'plugin')
 const id='a'.repeat(32)
 assert.equal(route(investigator,'/investigations/'+id).thread,id)
 assert.equal(urlFor(5,'skill',id),'/investigations/'+id)
 assert.equal(route(investigator,'/investigations/invalid').thread,undefined)
 for(const index of paths.keys()){
  assert.equal(permitted({role:'jury',local:true},index),false)
  assert.equal(permitted({role:'viewer',personalWorkspace:true},index),false)
 }
})
test('Every workspace path serves the public login shell',async()=>{
 for(const path of [...paths,'run-history','plugins','access','investigations/'+'c'.repeat(32),...['users','teams','roles','audit','workspaces'].map(s=>'admin/'+s)]){
  const response=await serve(new Request('https://localhost/'+path),{},null)
  assert.equal(response.status,200,path)
  assert.match(response.headers.get('Content-Type'),/text\/html/)
  const html=await response.text()
  assert.ok(html.includes('src="/app.js?v='+response.headers.get('X-DDopS-Client-SHA256')+'"'))
  assert.ok(!html.includes('Opening your delivery workspace'))
 }
})
