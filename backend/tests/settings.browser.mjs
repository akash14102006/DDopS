import assert from 'node:assert/strict'
import {TOTP} from 'otpauth'
import jsQR from 'jsqr'
import {openDB} from '../scripts/sqlite.mjs'
import {provision} from '../scripts/bootstrap-admin.mjs'
import {join} from 'node:path'

async function routeScreens(p,name){
 for(const width of [1366,390,320]){
  await p.setViewportSize({width,height:820})
  await p.evaluate(()=>document.fonts.ready)
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' at '+width)
  if(width!==320)await p.screenshot({path:'data/settings-shots/'+name+'-'+width+'.png',animations:'disabled',fullPage:true,mask:[p.locator('#st-user strong,.recent,[type=email],#st-body .team-request strong')]})
 }
 await p.setViewportSize({width:1366,height:840})
}
async function capture(p,root,slug,restricted=false){
 await p.goto(root+'/settings/'+slug)
 await p.locator('[data-settings-ready="'+slug+'"]').waitFor()
 if(restricted){
  await p.getByText('Administrator access required').waitFor()
  assert.equal(await p.locator('#accountOps').count(),0)
  assert.equal(await p.locator('#st-nav a[href$="administration"]').count(),0)
 }else{
  assert.equal(await p.locator('[aria-current=page]').getAttribute('href'),'/settings/'+slug)
  if(slug==='administration')await p.locator('#accountOps').waitFor()
 }
 for(const [width,height] of [[1366,900],[820,1024],[390,844],[320,680]]){
  await p.setViewportSize({width,height})
  await p.evaluate(()=>document.fonts.ready)
  const overflow=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('.st-block,.st-row,.st-shell form,.st-identity,.st-bar,button')].filter(el=>el.scrollWidth>el.clientWidth+1).map(x=>x.className||x.tagName))
  assert.deepEqual(overflow,[],slug+' at '+width+'px '+overflow.join())
  if(width!==320)await p.screenshot({path:'data/settings-shots/'+slug+(restricted?'-restricted':'')+'-'+width+'.png',animations:'disabled',fullPage:true,mask:[p.locator('#st-user strong,.st-identity p,.st-row p:has-text("@"),.st-row:has-text("Account ID") p')]})
 }
 console.log('PASS',slug,restricted?'restricted':'', 'desktop, tablet, mobile')
}
export async function viewerSettings(p,root,submit){
 await p.getByText('Profile saved.').waitFor()
 await p.reload()
 await p.locator('[data-account=profile]').waitFor()
 assert.equal(await p.inputValue('[name=name]'),'Settings Reviewer')
 for(const slug of ['profile','security','sessions','privacy','activity','notifications','legal','administration','danger-zone']){
  await capture(p,root,slug,slug==='administration')
  if(slug==='profile'){
   await p.click('#st-toggle')
   await p.locator('[aria-current=page]').waitFor()
   await p.click('#st-nav a[href$="security"]')
   await p.waitForURL('**/settings/security')
  }
  if(slug==='security'){
   await p.fill('[name=current]','incorrect')
   await p.fill('[name=password]','incorrect password')
   await p.click('[data-account=password] [type=submit]')
   await p.getByText('Incorrect current password.').waitFor()
  }
  if(slug==='sessions')await p.getByText('Current device').waitFor()
  if(slug==='privacy'){
   const download=p.waitForEvent('download')
   await p.click('[data-acct=export]')
   assert.equal((await download).suggestedFilename(),'ddops-account.json')
   await submit('request',{note:'Correct my display name'})
   await p.getByText('Request submitted.').waitFor()
  }
  if(slug==='notifications'){
   for(const text of ['Disable alerts','Enable alerts']){
    await p.click('[data-acct=notifications]')
    await p.getByText(text).waitFor()
   }
  }
  if(slug==='danger-zone'){
   await p.click('[data-acct=delete]')
   await p.locator('#st-dialog[open]').waitFor()
   assert.equal(await p.locator('[data-acct=cancel]').evaluate(x=>x===document.activeElement),true)
   await p.screenshot({path:'data/settings-shots/delete-confirmation-320.png'})
   await p.keyboard.press('Escape')
   await p.locator('#st-dialog').waitFor({state:'hidden'})
  }
 }
 await p.goto(root+'/settings/sessions')
 await p.click('[data-acct="logout-all"]')
 await submit('logout-all')
}
export async function adminSettings({p,root,submit,openLink,key,temp,password,withWorker}){
 const email='settings-admin@example.invalid'
 await p.click('[data-acct="signup"]')
 await p.check('[name=terms]')
 await submit('signup',{email,password})
 await openLink('verify')
 await submit('verify',{password})
 await submit('login',{email,password})
 await p.locator('.ws-stats').waitFor()
 await p.click('.ws-user summary')
 await p.click('.ws-user a[href="/settings/security"]')
 await p.click('[data-acct=mfa]')
  const pixels=await p.locator('#enrollment canvas').evaluate(c=>({
   width:c.width,data:Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data)
  }))
  const scanned=jsQR(new Uint8ClampedArray(pixels.data),pixels.width,pixels.width)
  assert.ok(scanned?.data.startsWith('otpauth://totp/DDopS:'))
  const params=new URL(scanned.data).searchParams
  assert.equal(params.get('issuer'),'DDopS')
  assert.ok(params.get('secret')===await p.locator('#enrollment code').textContent())
  const otp=new TOTP({secret:params.get('secret')})
 const enrolledAt=Date.now()
 await submit('confirm-mfa',{code:otp.generate({timestamp:enrolledAt})})
 const code=(await p.locator('.st-wrap pre').innerText()).split('\n')[0]
 // Wait for a new authenticator interval before the separate grant challenge.
 const nextStep=(Math.floor(enrolledAt/30000)+1)*30000
 if(Date.now()<nextStep)await new Promise(resolve=>setTimeout(resolve,nextStep-Date.now()+100))
 const db=openDB(join(temp,'data','ddops.db'))
 try{
  const {id:target,scope:source}=db.prepare('SELECT id,scope FROM accounts WHERE email=?').bind(email).first()
  const store=db.prepare('SELECT id FROM bootstrap_store').bind().first().id
  const approval={source,target,store,tenant:'local',operator:'owner',environment:'local',expires:Date.now()+60000}
  assert.equal(provision(db,approval,{environment:'local',operator:'owner',key,code:otp.generate(),apply:true}),'ok')
 }finally{db.close()}
 await p.goto(root+'/settings/administration')
 await p.click('[data-account=login] summary')
 await submit('login',{email,password,code})
 await p.locator('#accountOps').waitFor()
 await p.setViewportSize({width:1366,height:840})
 const pageErrors=[]
 p.on('pageerror',e=>pageErrors.push(e.name))
 await p.goto(root+'/')
 await p.waitForURL('**/dashboard')
 await p.locator('.ws-page').waitFor()
 await p.click('[data-a="nav:13"]')
 await p.waitForURL('**/investigations')
 await p.goBack()
 await p.waitForURL('**/dashboard')
 await p.locator('.ws-page').waitFor()
 for(const page of ['dashboard','investigations','reports','agents','workflows','guardrails','memory','models','skills','plugins','connectors','alerts','usage','knowledge-graph','delivery-tracking','monitoring','workspace-settings','tasks','delivery-overview','tracking-map','integrations','chat']){
  console.log('Checking',page)
  await p.goto(root+'/'+page)
  await p.locator('.actionApp #bar .barName').waitFor()
  assert.equal(new URL(p.url()).pathname,'/'+page)
  await routeScreens(p,'workspace-'+page)
 }
 assert.deepEqual(pageErrors,[])
 await p.locator('#actionForm').waitFor()
 if(withWorker){
  await p.locator('#modelChoice option[value=evidence]').waitFor({state:'attached',timeout:30000})
  await p.selectOption('#modelChoice','evidence')
  await p.fill('#query','Review website access denials in this session.')
  await p.click('#actionForm .send')
  await p.waitForURL(/\/investigations\/[a-f0-9]{32}$/, {timeout:20000})
  const report=p.locator('[data-a=exportRun]')
  await report.waitFor({timeout:30000})
  const path=new URL(p.url()).pathname
  await p.reload()
  await report.waitFor()
  const run=await p.evaluate(async path=>(await fetch('/api/ops'+path)).json(),path)
  assert.equal(run.id,path.split('/').at(-1))
  assert.ok(run.output.report&&run.events.length)
  console.log('PASS persisted LangGraph report',run.state,[...new Set(run.events.map(e=>e.node))].join(','))
  await routeScreens(p,'workspace-report')
  const download=p.waitForEvent('download')
  await report.click()
  assert.equal(await (await download).failure(),null)
  await p.goto(root+'/chat')
  await p.locator('#actionForm').waitFor()
 }else{
  await p.locator('#workerStatus').waitFor()
  assert.equal(await p.locator('#actionForm .send').isDisabled(),true)
  assert.equal(await p.locator('#modelChoice').inputValue(),'')
 }
 for(const [kind,button] of [['files','pickFiles'],['skills','pickSkill'],['plugins','pickPlugin']]){
  await p.click('[data-a="attach:'+kind+'"]')
  await p.locator('[data-a="'+button+'"]').waitFor()
 }
 for(const [index,selector] of [[12,'#llmDesk'],[3,'.inbox'],[11,'.signalViewport'],[1,'[aria-label="Search deliveries"]'],[7,'#main .padded:has-text("Monitoring collector")'],[8,'.settingsBody'],[5,'#actionForm']]){
  await p.locator('[data-a="nav:'+index+'"]:visible').first().click()
  await p.locator(selector).waitFor()
 }
 console.log('PASS administrator workspace, attachments and navigation',withWorker?'connected':'disconnected')
 await p.locator('[data-a="nav:8"]:visible').first().click()
 await p.click('[data-a="settingTab:tools"]')
 const summary=p.waitForResponse(r=>r.url()===root+'/api/observer/summary')
 await p.click('[data-a="nav:9"]')
 const response=await summary
 assert.equal(response.status(),200,'Observer summary unavailable')
 const observed=await response.json()
 assert.ok(observed.volume?.total>0,'Missing website counter, state '+observed.state+', gaps '+observed.coverage?.join(','))
 const trace=observed.traces.find(r=>r.trace_id&&r.operation)
 assert.ok(trace,'Missing website trace')
 await p.click('#observations [data-a="evidence:'+trace.trace_id+'"]')
 const evidence=p.locator('#modal[open] .evidence-row')
 await evidence.first().waitFor()
 const details=(await evidence.allTextContents()).join(' ')
 assert.match(details,/request.finished/)
 assert.match(details,/· trace ·/)
 console.log('PASS browser trace, matching log and website counter',trace.trace_id)
 await capture(p,root,'administration')
 for(const name of ['users','roles','workspaces','audit','teams']){
  await p.goto(root+'/admin/'+name)
  await p.locator('[data-settings-ready="'+name+'"] .st-block').first().waitFor()
  await routeScreens(p,'admin-'+name)
 }
 await p.locator('[data-account=invite]').waitFor()
 console.log('PASS isolated MFA, verified administrator and access controls')
 await p.setViewportSize({width:1366,height:840})
 const judge='settings-judge@example.invalid'
 await p.selectOption('[data-account=invite] select','jury')
 await submit('invite',{email:judge})
 await p.getByText('Invitation queued.').waitFor()
 await p.click('[data-acct=logout]')
 await p.click('[data-acct=signup]')
 await p.check('[data-account=signup] [name=terms]')
 await submit('signup',{email:judge,password})
 await openLink('verify')
 await submit('verify',{password})
 await submit('login',{email:judge,password})
 await p.waitForURL('**/dashboard')
 await p.goto(root+'/access')
 await p.locator('[data-account=join]').waitFor()
 await routeScreens(p,'workspace-access')
 await submit('join')
 await submit('login',{email:judge,password})
 await p.locator('.jury-review').waitFor()
 await routeScreens(p,'jury-dashboard')
 if(!withWorker)await p.getByText('No automated investigations to review.').waitFor()
 for(const width of [320,768,1366]){
  await p.setViewportSize({width,height:760})
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 for(const [path,method] of [['/api/ops/investigations','POST'],['/api/ops/llm','POST'],
    ['/api/observer/summary','GET'],['/api/account/operations','GET'],['/ops/graph/','GET']]){
  assert.equal(await p.evaluate(async([url,method])=>(await fetch(url,{method,headers:{'X-DDOps':'console'}})).status,[path,method]),403)
 }
 console.log('PASS invited jury read-only workspace and private API isolation')
}
