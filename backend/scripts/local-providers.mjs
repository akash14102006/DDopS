import {spawnSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {join} from 'node:path'

// Only the local account service gets these values. Never merge them into process.env.
export function localProviders(env=process.env){
 if(process.platform!=='win32'||!env.LOCALAPPDATA||env.NODE_ENV==='production'||env.NODE_ENV==='test'||env.NODE_TEST_CONTEXT||
    env.DDOPS_STORE||env.DB_FILE||env.USERS_FILE||env.DDOPS_CATALYST||env.DDOPS_NO_LOCAL_KEYS==='1')return env
 const file=join(env.LOCALAPPDATA,'DDopS','accounts.dpapi')
 if(!existsSync(file))return env
 const executable=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
 const script=[
  "$ErrorActionPreference='Stop'",
  'Add-Type -AssemblyName System.Security',
  "$data=[IO.File]::ReadAllBytes((Join-Path $env:LOCALAPPDATA 'DDopS\\accounts.dpapi'))",
  "$plain=[Security.Cryptography.ProtectedData]::Unprotect($data,$null,'CurrentUser')",
  '[Console]::Write([Text.Encoding]::UTF8.GetString($plain))'
 ].join(';')
 const result=spawnSync(executable,['-NoProfile','-NonInteractive','-Command',script],{
  windowsHide:true,timeout:10000,maxBuffer:16384,
  env:{SystemRoot:process.env.SystemRoot,LOCALAPPDATA:env.LOCALAPPDATA,TEMP:process.env.TEMP,TMP:process.env.TMP}
 })
 try{
  if(result.status!==0)throw Error()
  const stored=JSON.parse(result.stdout.toString('utf8'))
  if(stored.SMTP_HOST!=='smtp-relay.brevo.com'||stored.SMTP_PORT!=='587'||
     stored.POSTHOG_HOST!=='https://us.i.posthog.com')throw Error()
  const config={...env}
  for(const name of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','SMTP_USER','SMTP_PASSWORD','SMTP_FROM',
                      'SMTP_HOST','SMTP_PORT','POSTHOG_PROJECT_TOKEN','POSTHOG_PROJECT_ID','POSTHOG_HOST']){
   if(typeof stored[name]!=='string'||!/^[!-~]{1,512}$/.test(stored[name]))throw Error()
   config[name]=stored[name]
  }
  if(!config.GROQ_API_KEY&&existsSync(join(env.LOCALAPPDATA,'DDopS','groq.dpapi'))){
   const key=spawnSync(executable,['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop';$s=ConvertTo-SecureString (Get-Content -Raw (Join-Path $env:LOCALAPPDATA 'DDopS/groq.dpapi'));[Console]::Write(([Net.NetworkCredential]::new('',$s)).Password)"],
    {windowsHide:true,timeout:8000,maxBuffer:2048,env:{SystemRoot:process.env.SystemRoot,LOCALAPPDATA:env.LOCALAPPDATA}})
   if(key.status===0&&/^gsk_[a-zA-Z0-9_-]+$/.test(key.stdout.toString()))config.GROQ_API_KEY=key.stdout.toString()
   key.stdout?.fill(0)
  }
  return config
 }catch{
  throw Error('Cannot open local DDopS settings. Run the provider setup under the correct Windows account.')
 }finally{result.stdout?.fill(0)}
}
