import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {openDB} from './sqlite.mjs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('..',import.meta.url)))
const python=process.platform==='win32'?'agents/.venv/Scripts/python.exe':'python3'
let result
try{
 result=execFileSync(python,['agents/blind.py'],{encoding:'utf8',timeout:100000})
}catch(e){if(!e.stdout)throw e;result=e.stdout;process.exitCode=1}
const rows=JSON.parse(result)
if(rows.length!==18)throw Error('Incomplete detector evaluation')
const at=Date.now(),db=openDB('data/ddops.db')
try{
 db.batch(rows.map(x=>db.prepare('INSERT INTO runtime_evaluations VALUES(?,?,?,?,?,?)').bind(randomUUID(),at,x.category,1,x.passed,x.ms)))
 console.log(JSON.stringify({at,cases:rows.length,passed:rows.filter(x=>x.passed).length,mean_ms:rows.reduce((a,x)=>a+x.ms,0)/rows.length}))
}finally{db.close()}
