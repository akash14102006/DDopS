// Explicit live check. Clicking a specialist consumes the configured account's quota.
const {chromium}=require(require.resolve('playwright-core',{paths:[__dirname,'./data/browser-test']})),assert=require('node:assert/strict'),fs=require('node:fs')
const out='data/groq';fs.mkdirSync(out,{recursive:true})
const url=new URL(fs.readFileSync('data/sign-in.txt','utf8').trim())
assert.equal(url.origin,'http://127.0.0.1:8787')
;(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true})
 const p=await b.newPage({viewport:{width:1440,height:980}})
 p.setDefaultTimeout(10000)
 const errors=[]
 p.on('pageerror',e=>{console.log('error',e.message);errors.push(e.message)})
 p.on('response',r=>{if(r.status()>=400)console.log(new URL(r.url()).pathname,r.status())})
 const shot=name=>p.screenshot({path:out+'/'+name+'.png'})
 const click=a=>p.locator('[data-a="'+a+'"]:visible').last().click()
 const get=async path=>{const r=await p.request.get(url.origin+'/api/ops/'+path);assert(r.ok(),path+' '+r.status());return r.json()}
 try{
  const sess=await p.request.post(url.origin+'/api/session',{headers:{Origin:url.origin,Authorization:'Bearer '+url.hash.slice(7)},maxRedirects:0})
  assert.equal(sess.status(),204)
  const before=await get('usage')
  assert(before.configured)
  await p.goto(url.origin)
  await p.locator('#actionForm').waitFor()
  await shot('workspace')
  const agent=process.argv[2]||'api'
  let id
  if(/^[a-f0-9]{32}$/.test(agent)){
   id=agent;await click('chat:'+id)
  }else{
   await click('focus:'+agent)
   await p.locator('#reply').waitFor()
   id=await p.evaluate(()=>sessionStorage.getItem('ddops-thread'))
  }
  console.log('run',id)
  await p.locator('[data-a="exportRun"]').waitFor({timeout:65000})
  const r=await get('investigations/'+id),o=r.output
  console.log('result',r.agent,r.state,o.evidence.length,o.ai.status,o.ai.invalid_fields,o.judge.status,o.judge.invalid_fields,o.report.ai_assessment)
  console.log((await p.locator('.humanText').innerText()).slice(0,430))
  await shot('answer');await shot('result-'+agent)
  assert.equal(await p.locator('#terminal,.ideas').count(),0)
  assert.equal(await p.locator('#reply .agentNotebook').count(),1)
  if(agent==='delivery'&&!o.evidence.length){
   assert.equal(o.ai.status,'no_evidence')
   assert.equal(await p.locator('.receiptLine').count(),0)
   console.log('Verified empty delivery feed without inference');return
  }
  assert.equal(o.ai.status,'responded')
  assert(o.evidence.some(e=>o.ai.data.refs.includes(e.ref)))
  assert(o.ai.receipt.provider_id&&o.ai.receipt.input_tokens>0&&o.ai.receipt.output_tokens>0)
  assert.equal(o.judge.status,'responded')
  assert.equal(await p.locator('.receiptLine').count(),1)
  const after=await get('usage')
  console.log('meter',after.days[0])
  if(agent!==id)assert(after.days[0].requests>=(before.days[0]?.requests||0)+2)
  await click('usage');await p.locator('#llmDesk .lmKpis').first().waitFor();await shot('cost');await click('chat:'+id);await p.locator('#reply').waitFor()
  await p.setViewportSize({width:360,height:810})
  await shot('mobile')
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await p.setViewportSize({width:1440,height:980})
  if(process.argv.includes('library')){
   const menu=()=>click('chatMenu:'+id)
   const op=async name=>{await menu();await click('library:'+name+':'+id);await p.waitForTimeout(450)}
   const edit=async (name,text)=>{await menu();await click('editChat:'+name+':'+id);await p.fill('#chatValue',text);await click('library:'+name+':'+id);await p.locator('#chatValue:visible').waitFor({state:'hidden'});await p.waitForTimeout(300)}
   await op('pin')
   await edit('rename','Website '+r.agent+' review')
   await edit('move','Website')
   await menu();await shot('options')
   await click('editChat:share:'+id)
   const link=await p.locator('input[aria-label="Chat link"]').inputValue()
   assert.equal(link,url.origin+'/#chat='+id)
   await click('close')
   await op('lock')
   const item=(await get('investigations')).find(x=>x.id===id)
   assert(item.pinned&&item.locked&&item.project==='Website'&&item.title.startsWith('Website'))
   await op('unlock');await op('unpin');await op('remove');await op('archive')
   await click('history');await click('archived');await op('restore')
   assert(!(await get('investigations')).find(x=>x.id===id).archived)
   await p.goto(url.origin+'/');await p.goto(link);await p.reload()
   await p.locator('#reply').waitFor()
  }
  assert.deepEqual(errors,[])
  console.log('PASS')
 }catch(e){await shot('failed');console.log((await p.locator('body').innerText()).slice(-185));throw e}
 finally{await b.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
