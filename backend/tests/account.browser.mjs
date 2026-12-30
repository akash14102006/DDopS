// Isolated TLS mail receiver. Never contacts a real mailbox or existing workspace.
import {viewerSettings,adminSettings} from './settings.browser.mjs'
import {SMTPServer} from 'smtp-server'
import selfsigned from 'selfsigned'
import {chromium} from 'playwright-core'
import {randomBytes} from 'node:crypto'
import {mkdtempSync,cpSync,writeFileSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
const key=randomBytes(32).toString('base64')
const store='.verify-'+randomBytes(8).toString('hex')
const temp=mkdtempSync(join(tmpdir(),'ddops-identity-'))
const pair=await selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,extensions:[{name:'subjectAltName',altNames:[{type:2,value:'localhost'},{type:7,ip:'127.0.0.1'}]}]})
writeFileSync(join(temp,'root.pem'),pair.cert)
cpSync('drizzle',join(temp,'drizzle'),{recursive:true})
const auth=randomBytes(24).toString('hex'),mail=[]
const smtp=new SMTPServer({secure:true,key:pair.private,cert:pair.cert,disabledCommands:['STARTTLS'],
 onAuth(a,s,cb){cb(a.password===auth?null:Error(),{user:a.username})},
 onData(stream,s,cb){let msg='';stream.on('data',d=>msg+=d);stream.on('end',()=>{mail.push(msg.replace(/=\r?\n/g,'').replaceAll('=3D','='));cb()})}})
smtp.on('error',e=>console.log(e.code))
const root='http://127.0.0.1:18379'
const withWorker=process.argv.includes('--with-worker')
let browser,proc,worker
try{
 const runtime={PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,LOCALAPPDATA:temp,
  TEMP:temp,TMP:temp,DDOPS_NO_LOCAL_KEYS:'1',FEDEX_ENABLED:'false',DDOPS_GRAPH:'off',DDOPS_PROMETHEUS:'off'}
 const liveReview=process.argv.includes('--live-personal')
 if(liveReview){
  runtime.GROQ_API_KEY=(await import('../scripts/local-providers.mjs')).localProviders().GROQ_API_KEY
  assert.ok(runtime.GROQ_API_KEY,'A private Groq configuration is required')
 }
 if(withWorker){
  // Use the packaged web assets with the local entry point. Never inherit cloud secrets.
  const bundle=execFileSync(process.execPath,['scripts/pack-catalyst.mjs'],{encoding:'utf8'}).trim()
  cpSync(bundle,temp,{recursive:true})
  Object.assign(runtime,{DDOPS_HOME:join(temp,'agents','.runtime'),DDOPS_AGENT_PORT:'18971'})
  worker=spawn(resolve('agents/.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python'),['server.py'],{
   cwd:resolve('agents'),windowsHide:true,env:{...runtime,DDOPS_BRIDGE:'1',DDOPS_PARENT_WATCH:'1',
    DDOPS_AUTH_DB:join(temp,'data','ddops.db'),DDOPS_MCP_SERVER:join(temp,'observer','mcp.cjs'),
    GRAPH_HOME:join(temp,'data','graph3d'),HF_HUB_OFFLINE:'1',DDOPS_DEEP:'0'}})
  worker.stderr.on('data',chunk=>{if(/Error:/.test(chunk))console.error('Local worker raised an error')})
 }else runtime.DDOPS_STORE=store
 await new Promise(ok=>smtp.listen(18465,'127.0.0.1',ok))
 proc=spawn(process.execPath,[withWorker?join(temp,'scripts/server.mjs'):resolve('scripts/server.mjs')],{cwd:temp,windowsHide:true,env:{...runtime,
  GOOGLE_CLIENT_ID:randomBytes(12).toString('hex'),GOOGLE_CLIENT_SECRET:randomBytes(32).toString('hex'),
  PORT:18379,DDOPS_MFA_KEY:key,DDOPS_MAIL_APPROVED:'1',SMTP_HOST:'127.0.0.1',SMTP_PORT:'18465',SMTP_TLS:'implicit',SMTP_USER:'isolated',SMTP_PASSWORD:auth,SMTP_FROM:'mail@example.invalid',NODE_EXTRA_CA_CERTS:join(temp,'root.pem')}})
 proc.stdout.on('data',chunk=>{
  for(const line of chunk.toString().split('\n')){
   try{
    const item=JSON.parse(line)
    if(item.component==='observer'&&['connection','summary'].includes(item.action))
     console.log('MCP',item.action,item.outcome)
   }catch{}
  }
 })
 proc.stderr.on('data',d=>console.log(d.toString().slice(0,135)))
 for(let i=0;i<80;i++){if(await fetch(root+'/healthz').then(r=>r.ok).catch(()=>false))break;await wait(250)}
 assert.equal(proc.exitCode,null)
 browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),headless:true})
 const p=await browser.newPage({viewport:{width:390,height:844}})
 p.setDefaultTimeout(9000)
 p.on('pageerror',e=>console.error(e.message.slice(0,80)))
 const form=k=>p.locator('[data-account="'+k+'"]')
 const submit=async(k,fields={})=>{
  for(const [n,v] of Object.entries(fields))await form(k).locator('[name="'+n+'"]').fill(v)
  const result=p.waitForResponse(r=>r.url()===root+'/api/account/'+k)
  await form(k).locator('button[type=submit]').click()
  const r=await result
  console.log(k,r.status())
  assert.ok(r.ok())
  return r
 }
 const openLink=async k=>{
  for(let i=0;i<50;i++){
   const link=mail.join('\n').match(new RegExp('#'+k+'=[\\w-]{43}'))
   if(link)mail.length=0
   if(link){await p.goto('about:blank');await p.goto(root+'/'+link[0]);return}
   await wait(500)
  }
  throw Error('No '+k+' mail in isolated sink')
 }
 await p.goto(root)
 await form('login').waitFor()
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 // Inspect outgoing form actions without sending a Google request or accepting live terms.
 const submissions=[]
 await p.route('**/api/account/*',async route=>{
  const req=route.request()
  if(req.method()!=='POST')return route.continue()
  submissions.push(new URL(req.url()).pathname)
  return route.abort()
 })
 const google=form('google'),button=google.locator('button[type=submit]')
 await button.click()
 assert.equal(await google.evaluate(el=>el.checkValidity()),false)
 assert.deepEqual(submissions,[])
 for(const action of ['click','keyboard']){
  await google.locator('[name=terms]').check()
  const requested=p.waitForRequest(req=>req.method()==='POST'&&req.url().startsWith(root+'/api/account/'))
  if(action==='click')await button.click()
  else await button.press('Enter')
  assert.equal((await requested).url(),root+'/api/account/google')
  await p.reload()
  await google.waitFor()
 }
 assert.deepEqual(submissions,['/api/account/google','/api/account/google'])
 await p.unroute('**/api/account/*')
 console.log('Google form validation, click and Enter routed separately from password login')
 await p.goto(root+'/api/account/callback')
 await google.waitFor()
 assert.match(await p.locator('#loginNotice').innerText(),/Support reference/)
 assert.equal(new URL(p.url()).hash,'')
 assert.equal(await form('login').isVisible(),true)
 assert.equal(await p.locator('[data-acct="forgot"]').isVisible(),true)
 assert.equal(await p.evaluate(async()=>(await fetch('/api/account/me')).status),401)
 console.log('Rejected OAuth callback keeps sign-in and recovery controls available')
 await p.screenshot({path:'data/account-mobile.png'})
 await p.click('[data-acct="signup"]')
 await form('signup').locator('[name="terms"]').check()
 const email='isolated@example.invalid',password=randomBytes(20).toString('hex')
 await submit('signup',{email,password})
 await form('login').waitFor()
 await form('login').locator('[name=email]').fill(email)
 await form('login').locator('[name=password]').fill(password)
 const failed=p.waitForResponse(r=>r.url()===root+'/api/account/login')
 await form('login').locator('button[type=submit]').click()
 const deniedResponse=await failed
 assert.equal(deniedResponse.status(),401)
 const ref=deniedResponse.headers()['x-request-id']
 assert.match(ref,/^[0-9a-f-]{36}$/)
 assert.match(deniedResponse.headers()['x-trace-id'],/^[0-9a-f]{32}$/)
 await p.locator('#loginNotice').waitFor()
 const notice=await p.locator('#loginNotice').innerText()
 assert.ok(notice.includes(ref)&&notice.includes('verification link')&&!notice.includes(email))
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 assert.equal((await p.context().cookies(root)).some(c=>c.name==='ddops'),false)
 await openLink('verify')
 await submit('verify',{password})
 await submit('login',{email,password})
 await p.waitForURL('**/dashboard')
 await p.getByRole('heading',{name:'Dashboard',exact:true}).waitFor()
 assert.equal(await p.locator('.st-side,[data-acct=delete]').count(),0)
 for(const width of [320,390,1366]){
  await p.setViewportSize({width,height:840})
  await p.locator('.ws-stats').waitFor()
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await p.screenshot({path:'data/settings-shots/personal-dashboard-'+width+'.png',fullPage:true,mask:[p.locator('#st-user strong')]})
 }
 await p.setViewportSize({width:1366,height:840})
 let reads=0
 const countReads=req=>{if(req.url().endsWith('/api/account/personal-history'))reads++}
 p.on('request',countReads)
 await p.evaluate(()=>{window.shellNodes=['#rail .tray','#bar .barName','#main'].map(s=>document.querySelector(s))})
 for(const [key,path] of [['nav:5','chat'],['nav:13','investigations'],['history','run-history'],['nav:2','tracking-map'],['nav:14','reports'],['nav:11','knowledge-graph'],['nav:9','monitoring'],['nav:12','usage'],['nav:15','agents'],['nav:16','workflows'],['nav:17','memory'],['nav:19','models'],['kind:skill','skills'],['kind:plugin','plugins'],['nav:7','connectors'],['nav:8','settings/profile'],['nav:20','dashboard']]){
  await p.locator('#rail .tray [data-a="'+key+'"]').first().click()
  await p.waitForURL(root+'/'+path)
  await p.locator('#main:not([aria-busy])').waitFor()
  if(path==='run-history')await p.getByRole('heading',{name:'Run history',exact:true}).waitFor()
  if(path==='tracking-map')await p.locator('#street-open').waitFor()
  if(path==='monitoring')await p.locator('[data-trace] summary').first().waitFor({timeout:16000})
  if(path==='knowledge-graph')await p.frameLocator('iframe').getByText('No personal investigations yet.').waitFor()
  assert.ok(await p.evaluate(()=>window.shellNodes?.every(n=>n.isConnected)),path)
 }
 await p.goBack()
 await p.locator('[data-settings-ready="profile"]').waitFor()
 await p.goForward()
 await p.locator('.ws-stats').waitFor()
 assert.equal(reads,0)
 p.off('request',countReads)
 console.log('PASS 17 personal routes and back/forward without shell replacement or extra history requests')
 for(const page of ['investigations','knowledge-graph','reports']){
  await p.goto(root+'/'+page)
  await p.waitForURL('**/'+page)
  await (page==='knowledge-graph'?p.frameLocator('iframe'):p).getByText('No personal investigations yet.',{exact:false}).first().waitFor()
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 await p.goto(root+'/chat')
 await p.locator('#actionForm textarea').waitFor()
 assert.equal(await p.locator('[data-acct=request-access]').count(),0)
 for(const width of [390,1366]){
  await p.setViewportSize({width,height:860})
  await p.click('[data-a="focus:sql"]')
  assert.equal(await p.locator('#focusAgent').inputValue(),'sql')
  await p.click('[data-a="attach:plugins"]')
  await p.click('[data-a="usePlugin:0"]')
  await p.locator('[data-a="unfile:plugin"]').click()
  await p.screenshot({path:'data/settings-shots/agent-restored-'+width+'.png'})
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 if(liveReview){
  await p.click('[data-a="attach:plugins"]')
  await p.click('[data-a="usePlugin:2"]')
  await p.fill('#query','PostgreSQL rejected SELECT DISTINCT with SQLSTATE 42P10 when ordering by an unselected timestamp. How can we return one row per service ordered by latest span?')
  const pending=p.waitForResponse(r=>r.url()===root+'/api/account/personal-ask',{timeout:35000})
  await p.click('#actionForm .send')
  const response=await pending
  assert.equal(response.status(),200)
  const packets=(await response.text()).trim().split('\n').map(line=>JSON.parse(line))
  assert.ok(packets.some(p=>p.event?.action==='inference'))
  const receipt=packets.at(-1).report
  await p.locator('#private-result table').waitFor()
  assert.ok(await p.evaluate(()=>document.querySelector('#private-result').getBoundingClientRect().top<document.querySelector('#actionForm').getBoundingClientRect().top))
  assert.ok(receipt.tokens>0&&receipt.answer.length)
  assert.ok(['sql','recent_logs','recent_metrics','recent_traces','groq','review'].every(name=>receipt.evidence.some(e=>e.action===name)))
  await p.locator('#private-result .proof-bars button').first().click()
  await p.locator('#private-result .proof-row[open] code').first().waitFor()
  assert.equal(await p.locator('#private-result .proof-pie').count(),1)
  await p.click('.compare-live > summary')
  await p.locator('.current-proof .proof-bars button').first().click()
  await p.locator('.current-proof details[open] code').first().waitFor()
  await p.click('.compare-live > summary')
  await p.screenshot({path:'data/settings-shots/structured-result.png',fullPage:true})
  await p.click('#private-result a')
  await p.locator('[data-a^="personalExport:"]').waitFor()
  await p.reload()
  await p.locator('[data-a^="personalExport:"]').waitFor()
  await p.goto(root+'/knowledge-graph')
  await p.frameLocator('iframe').locator('#counts').filter({hasText:/[1-9]/}).waitFor()
  console.log('PASS Groq, MCP, SQL, graph and report reload',receipt.tokens,'tokens')
  await p.goto(root+'/chat')
 }
 await p.locator('#bar [data-a=usage]').click()
 await p.getByText('24 hours',{exact:false}).first().waitFor()
 assert.equal(await p.locator('.lmChart').count(),3)
 assert.equal(await p.locator('.quota progress').count(),6)
 for(const pass of [1,2]){
  for(const width of [390,1366]){
   await p.setViewportSize({width,height:900})
   const mode=await p.locator('#llmDesk').getAttribute('data-mode')
   await p.screenshot({path:'data/settings-shots/usage-'+mode+'-'+width+'.png',fullPage:true})
   assert.ok(await p.locator('.quota,.usageRow,#llmDesk').evaluateAll(nodes=>nodes.every(n=>n.scrollWidth<=n.clientWidth+1)))
  }
  await p.click('[data-a=privateTheme]')
 }
 await p.goto(root+'/access')
 await p.locator('[data-acct=request-access]').waitFor()
 await p.click('[data-acct=request-access]')
 await p.getByText('Waiting for an administrator').waitFor()
 await p.reload()
 await p.getByText('Waiting for an administrator').waitFor()
 await p.click('[data-acct=cancel-access]')
 await p.click('#st-dialog button[type=submit]')
 await p.getByText('Request withdrawn.').waitFor()
 const cookie=(await p.context().cookies(root)).find(c=>c.name==='ddops')
 assert.ok(cookie?.httpOnly&&cookie.sameSite==='Strict'&&cookie.path==='/')
 const loggedOut=await p.evaluate(async()=>(await fetch('/api/logout',{method:'POST'})).status)
 assert.equal(loggedOut,204)
 assert.equal((await p.context().cookies(root)).some(c=>c.name==='ddops'),false)
 assert.equal(await p.evaluate(async()=>(await fetch('/api/me')).status),401)
 await p.goto(root)
 await submit('login',{email,password})
 await p.locator('.ws-stats').waitFor()
 await p.goto(root+'/settings/profile')
 await form('profile').waitFor()
 console.log('PASS pending verification, support reference, session cookie, logout and re-login')
 const profile=await p.evaluate(async()=>await (await fetch('/api/me')).json())
 assert.equal(profile.role,'viewer')
 assert.equal(profile.personalWorkspace,true)
 const denied=await p.evaluate(()=>Promise.all(['/api/ops/overview','/api/ops/investigations/logs','/api/observer/summary',
   '/api/ops/llm/live','/api/account/operations','/mcp','/graph/'].map(async path=>(await fetch(path)).status)))
 assert.deepEqual(denied,Array(7).fill(403))
 assert.equal(await p.locator('#accountOps').count(),0)
 await p.reload()
 await form('profile').waitFor()
 assert.equal(await p.locator('#accountOps').count(),0)
 assert.equal(await p.evaluate(async()=>(await fetch('/api/account/operations')).status),403)
 console.log('PASS isolated Viewer denied shared APIs before and after reload')
 await submit('profile',{name:'Settings Reviewer'})
 await viewerSettings(p,root,submit)
 const resetHelp=async address=>{
  await p.click('[data-acct="forgot"]')
  const response=await submit('forgot',{email:address})
  assert.equal(response.status(),202)
  const id=response.headers()['x-request-id']
  assert.match(id,/^[a-f0-9-]{36}$/)
  const status=p.locator('#loginNotice[role=status]')
  await status.waitFor()
  const text=await status.innerText()
  assert.ok(text.includes(id)&&!text.includes(address)&&text.includes('Resend verification'))
  assert.equal(await status.evaluate(el=>el.scrollWidth<=el.clientWidth),true)
  return text.replace(id,'[reference]')
 }
 const unknownHelp=await resetHelp('missing@example.invalid')
 assert.equal(await resetHelp(email),unknownHelp)
 console.log('Same reset guidance and a unique support reference for both outcomes')
 await openLink('reset')
 const next=randomBytes(20).toString('hex')
 await submit('reset',{password:next})
 await submit('login',{email,password:next})
 await p.waitForURL('**/dashboard')
 await p.goto(root+'/settings/danger-zone')
 await p.click('[data-acct=delete]')
 await form('delete').waitFor()
 await submit('delete',{confirm:'DELETE'})
 await form('login').waitFor()
 assert.equal(await p.evaluate(async()=>(await fetch('/api/me')).status),401)
 console.log('PASS isolated browser, SMTP TLS and revocation')
 mail.length=0
 await adminSettings({p,root,submit,openLink,key,temp,password,withWorker})
}finally{
 await browser?.close()
 if(proc&&proc.exitCode===null){proc.kill();await once(proc,'exit')}
 if(worker&&worker.exitCode===null&&worker.signalCode===null){
  // On Windows the venv launcher can exit before Python releases the test files.
  const done=once(worker,'exit')
  const timeout=setTimeout(()=>worker.kill(),8000)
  worker.stdin.end()
  try{await done}finally{clearTimeout(timeout)}
 }
 smtp.close()
 rmSync(resolve('observer',store),{recursive:true,force:true,maxRetries:4})
 if(temp.startsWith(join(tmpdir(),'ddops-identity-'))){
  for(let retry=0;;retry++){
   try{rmSync(temp,{recursive:true,force:true});break}
   catch(e){
    if(retry>=10||!['EPERM','EBUSY','ENOTEMPTY'].includes(e.code))throw e
    await wait(100*(retry+1))
   }
  }
 }
}
