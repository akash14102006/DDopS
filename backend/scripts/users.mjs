import {randomBytes,createHash} from 'node:crypto'
import {readFileSync,existsSync,writeFileSync,renameSync} from 'node:fs'
const [actor,role,scope='delivery']=process.argv.slice(2)
if(!['admin','operator','viewer','reviewer'].includes(role)||![actor,scope].every(v=>v&&/^[\w.-]{1,80}$/.test(v)))throw Error('Usage: node scripts/users.mjs ACTOR admin|operator|reviewer|viewer SCOPE')
const path=process.env.USERS_FILE||'users.json'
const rows=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):[]
if(rows.some(u=>u.actor===actor&&u.scope===scope))throw Error('That user already exists.')
const token=randomBytes(32).toString('base64url')
rows.push({actor,role,scope,tokenHash:createHash('sha256').update(token).digest('hex')})
writeFileSync(path+'.tmp',JSON.stringify(rows,null,2),{mode:0o600,flag:'wx'})
renameSync(path+'.tmp',path)
console.log('Store this private sign-in URL now. It will not be shown again.\n'+(process.env.ORIGIN||'http://127.0.0.1:8787')+'/#login='+token)
