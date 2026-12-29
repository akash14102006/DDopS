import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {localProviders} from '../scripts/local-providers.mjs'

test('Windows provider settings stay outside the environment and isolated runs',{skip:process.platform!=='win32'},t=>{
 const dir=mkdtempSync(join(tmpdir(),'ddops-sealed-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 mkdirSync(join(dir,'DDopS'))
 const environment={LOCALAPPDATA:dir}
 assert.equal(localProviders(environment),environment)
 const data={SMTP_HOST:'smtp-relay.brevo.com',SMTP_PORT:'587',POSTHOG_HOST:'https://us.i.posthog.com',FEDEX_ENABLED:'true'}
 for(const field of ['SMTP_USER','SMTP_PASSWORD','SMTP_FROM','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','POSTHOG_PROJECT_TOKEN','POSTHOG_PROJECT_ID'])data[field]=randomUUID()
 const file=join(dir,'DDopS','accounts.dpapi')
 const script="Add-Type -AssemblyName System.Security; $data=[Text.Encoding]::UTF8.GetBytes([Console]::In.ReadToEnd());[IO.File]::WriteAllBytes($env:TARGET,[Security.Cryptography.ProtectedData]::Protect($data,$null,'CurrentUser'))"
 const child=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,env:{SystemRoot:process.env.SystemRoot,TARGET:file},input:JSON.stringify(data)})
 assert.equal(child.status,0)
 const env=localProviders(environment)
 assert.equal(env.GOOGLE_CLIENT_SECRET,data.GOOGLE_CLIENT_SECRET)
 assert.equal(env.SMTP_PASSWORD,data.SMTP_PASSWORD)
 assert.equal(env.POSTHOG_PROJECT_TOKEN,data.POSTHOG_PROJECT_TOKEN)
 assert.equal(env.FEDEX_ENABLED,undefined)
 assert.equal(environment.SMTP_PASSWORD,undefined)
 writeFileSync(file,randomUUID())
 for(const exclusion of [{NODE_ENV:'production'},{DB_FILE:'isolated'},{DDOPS_STORE:'isolated'},{DDOPS_CATALYST:'1'},{USERS_FILE:'isolated'},{DDOPS_NO_LOCAL_KEYS:'1'},{NODE_TEST_CONTEXT:'child'}]){
  const isolated={...environment,...exclusion}
  assert.equal(localProviders(isolated),isolated)
 }
 assert.throws(()=>localProviders(environment),{message:'Cannot open local DDopS settings. Run the provider setup under the correct Windows account.'})
})
