// Local browser regression with an optional real investigation. No fixtures or carrier requests.
const assert=require('node:assert/strict')
const {chromium}=require(require.resolve('playwright-core',{paths:[__dirname,'./data/browser-test']}))
const fs=require('node:fs'), path=require('node:path')
const out='docs/motion'
fs.mkdirSync(out,{recursive:true})
const origin='http://127.0.0.1:8787'
const key=path.resolve('data/sign-in.txt')
assert.equal(new URL(fs.readFileSync(key,'utf8').trim()).origin,origin)
async function main(){
 const browser=await chromium.launch({channel:'chrome',headless:true})
 const issues=[],loads={}
 try{
  const p=await browser.newPage({viewport:{width:1440,height:1000}})
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>issues.push(e.message.slice(0,200)))
  p.on('console',msg=>{if(msg.type()==='error'&&!msg.text().includes('401'))issues.push([new URL(msg.location().url||origin).pathname,msg.text().slice(0,180)])})
  p.on('response',r=>{
   const route=new URL(r.url()).pathname
   if(route.startsWith('/ddops-motion/'))loads[route]=(loads[route]||0)+1
   if(r.status()>=400&&!(route==='/api/me'&&r.status()===401))issues.push([route,r.status()])
  })
  const artwork=name=>p.locator('ddops-motion[name="'+name+'"]')
  async function ready(name){
   const a=artwork(name)
   await a.scrollIntoViewIfNeeded()
   await p.waitForFunction(n=>document.querySelector('ddops-motion[name="'+n+'"]')?.dataset.state==='ready',name)
   assert.equal(await a.count(),1)
   assert.equal(await a.getAttribute('aria-hidden'),'true')
   assert.equal(await a.locator('.stage > svg').count(),1)
   return a
  }
  async function capture(label){
   await p.evaluate(()=>document.fonts.ready)
   const measure=await p.evaluate(()=>{
    const {clientWidth,scrollWidth}=document.documentElement
    const art=[...document.querySelectorAll('ddops-motion')].filter(el=>el.offsetWidth).map(el=>{
     const r=el.getBoundingClientRect()
     const stage=el.shadowRoot.querySelector('.stage').getBoundingClientRect()
     if(Math.abs(stage.top-r.top)>1||Math.abs(stage.left-r.left)>1||Math.abs(r.width-stage.width)>1||Math.abs(r.height-stage.height)>1)throw Error('Artwork exceeds host')
     const details=el.closest('.sourceSetup')?.querySelector('.timeline')
     if(details){
      const t=details.getBoundingClientRect()
      if(Math.min(stage.right,t.right)>Math.max(stage.left,t.left)&&Math.min(stage.bottom,t.bottom)>Math.max(stage.top,t.top))throw Error('Artwork overlaps source timeline')
     }
     return [el.getAttribute('name'),Math.round(r.left),Math.round(r.right),Math.round(r.width),Math.round(r.height)]
    })
    return {clientWidth,scrollWidth,art}
   })
   console.log(label,JSON.stringify(measure))
   if(measure.scrollWidth>measure.clientWidth+1||measure.art.some(a=>a[1]<0||a[2]>measure.clientWidth+1))issues.push('overflow '+label)
   await p.screenshot({path:out+'/'+label+'.png'})
  }
  async function navigate(i,name){
   if(!await p.locator('.tray').isVisible())await p.locator('[data-a="fold"]:visible').last().click()
   await p.locator('.tray [data-a="nav:'+i+'"]').first().click()
   if(i===5){await p.locator('#actionForm').waitFor();return}
   const a=await ready(name)
   assert.equal(await p.locator('#main ddops-motion').count(),1)
   return a
  }
  await p.goto(origin)
  await p.locator('#chooseLogin').waitFor()
  {
   const sign=await ready('sign-in')
   await p.waitForFunction(()=>document.querySelector('ddops-motion[name=sign-in]')?.anim?.currentFrame>8)
   await capture('sign-in')
   await p.locator('#loginFile').setInputFiles(key)
  }
  await ready('verified')
  await capture('verified')
  await p.locator('#actionForm').waitFor()
  await p.locator('#notice').waitFor({state:'hidden'})
  await capture('overview')
  const scenes=[[1,'courier'],[2,'tracking'],[7,'connections']]
  for(const [w,h,variant] of [[1440,1000,'desktop'],[390,844,'mobile']]){
   await p.setViewportSize({width:w,height:h})
   await p.emulateMedia({reducedMotion:variant==='desktop'?'no-preference':'reduce'})
   for(const [i,name] of scenes){
    const a=await navigate(i,name)
    if(name!=='courier'){
     await p.waitForFunction(n=>document.querySelector('ddops-motion[name="'+n+'"]')?.anim?.currentFrame>8,name)
     if(variant==='mobile')assert.ok(await a.evaluate(el=>el.anim.isPaused))
    }else await a.locator('img').waitFor()
    await p.evaluate(()=>window.scrollTo(0,0))
    await capture(variant+'-'+name)
   }
  }
  await p.setViewportSize({width:320,height:700})
  await navigate(5,'investigate')
  await capture('compact-investigate')
  await p.setViewportSize({width:1280,height:850})
  const outgoing=await (await navigate(1,'courier')).elementHandle()
  await navigate(7,'connections')
  assert.ok(await outgoing.evaluate(el=>!el.isConnected&&!el.anim&&!el.stage.childElementCount))
  const original=await artwork('connections').elementHandle()
  await navigate(5,'investigate')
  assert.ok(await original.evaluate(el=>!el.isConnected&&!el.anim&&!el.stage.childElementCount))
  if(process.env.DDOPS_VERIFY_INVESTIGATION==='1'){
   // Explicit opt-in. A real Explain errors request is retained in the local history.
   await p.emulateMedia({reducedMotion:'no-preference'})
   await p.locator('[data-a="explain"]').first().click()
   await p.locator('#modelActivity ddops-motion').waitFor({timeout:100000})
   await ready('thinking')
   assert.ok(await p.locator('.agentFlow .working').count()>0)
   await capture('active-investigation')
   await p.locator('[data-a="exportRun"]').waitFor({timeout:240000})
   assert.equal(await artwork('thinking').count(),0)
   assert.match(await p.locator('#outputLog').textContent(),/judge · finished/)
   await p.locator('[data-a="inspectRun"]').click()
   const details=p.locator('#modal details').first()
   await details.locator('summary').click()
   if(await artwork('code-review').count()){
    await ready('code-review')
    await capture('code-evidence')
   }
   await p.locator('#modal [data-a="close"]').click()
  }
  await p.locator('.tray [data-a="nav:8"]').click()
  await p.locator('#main [data-a="nav:10"]').first().click()
  assert.equal(await p.getByRole('switch',{name:'FedEx'}).getAttribute('aria-checked'),'false')
  console.log('Asset requests',loads,'Unexpected errors',issues)
  assert.deepEqual(issues,[])
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
