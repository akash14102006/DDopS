import fs from 'node:fs'
const findings=[]
if(process.env.NODE_ENV!=='production')findings.push('Development mode is enabled.')
if(!process.env.ORIGIN?.startsWith('https://'))findings.push('Set an HTTPS origin behind a trusted gateway.')
const path=process.env.USERS_FILE
if(!path||!fs.existsSync(path))findings.push('No account file is configured.')
else if(process.platform!=='win32'&&(fs.statSync(path).mode&0o007))findings.push('Remove world access from the account file.')
try{
 for(const p of Object.values(JSON.parse(process.env.MCP_PROFILES||'{}'))){
  if(!p.url.startsWith('https://'))findings.push('Review an unencrypted tool connection.')
  if(Object.values(p.tools).some(t=>t.readOnly!==true))findings.push('A provider mapping is missing its read-only declaration.')
 }
}catch{findings.push('Invalid tool configuration.')}
if(process.env.AI_BASE_URL&&!/^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(process.env.AI_BASE_URL))findings.push('Review model endpoint transport.')
for(const item of findings)console.log(item)
console.log('Configuration findings:',findings.length)
process.exitCode=Number(findings.length>0)
