import {scrypt,timingSafeEqual,randomUUID} from 'node:crypto'
import {promisify} from 'node:util'
import {readFileSync} from 'node:fs'
const derive=promisify(scrypt)
const verifier=JSON.parse(readFileSync(new URL('./jury-verifier.json',import.meta.url)))
const settings={N:131072,r:8,p:1,maxmem:256*1024*1024}

// This account is only for a fresh, local evaluation workspace.
export function localJury(env,preview,host,origin,port){
 if(env.DDOPS_JURY!=='1')return false
 if(preview||env.NODE_ENV==='production'||env.USERS_FILE||env.DB_FILE||env.DDOPS_STORE||env.DDOPS_HOME||
    host!=='127.0.0.1'||origin!=='http://127.0.0.1:'+port||env.FEDEX_ENABLED==='true'){
  throw Error('Jury sign-in requires an isolated loopback workspace.')
 }
 return true
}
export function juryLogin(credentials=verifier,allowStream=false){
 let busy=false
 const attempts=[],visits=[]
 return async function check(req){
  const now=Date.now()
  while(attempts.length&&attempts[0]<=now-60000)attempts.shift()
  if(busy||attempts.length>=5)return {status:429,retry:Math.max(1,Math.ceil((attempts[0]+60000-now)/1000))}
  attempts.push(now)
  if(req.headers['content-type']?.split(';')[0]!=='application/json')return {status:415}
  const size=req.headers['content-length']
  if(!(allowStream&&size===undefined)&&(!/^[0-9]{1,4}$/.test(size)||Number(size)>512))return {status:413}
  busy=true
  try{
   const chunks=[]
   let bytes=0
   for await(const chunk of req){
    bytes+=Buffer.byteLength(chunk)
    if(bytes>512)return {status:413}
    chunks.push(Buffer.from(chunk))
   }
   const data=JSON.parse(Buffer.concat(chunks).toString('utf8'))
   const invited=allowStream&&typeof data?.invitation==='string'
   const password=invited?data.invitation:typeof data?.password==='string'?data.password:''
   // Public evaluation pass. Never grant access to the private jury actor.
   if(allowStream&&!invited&&credentials.publicJury===true&&data?.login==='jury'&&password==='Trace2027'){
    attempts.pop()
    while(visits.length&&visits[0]<=now-60000)visits.shift()
    if(visits.length>=30)return {status:429,retry:60}
    visits.push(now)
    return {status:204,user:{actor:'guest-'+randomUUID(),role:'jury',scope:'local',guest:true}}
   }
   const key=await derive(password,credentials.salt,64,allowStream?{...settings,N:16384,p:8}:settings)
   if(invited&&(!credentials.invite||!(credentials.until>Date.now())))return {status:401}
   if(!timingSafeEqual(key,Buffer.from(invited?credentials.invite:credentials.hash,'hex'))||data?.login!=='jury')return {status:401}
   attempts.length=0
   return {status:204,user:{actor:'jury',role:'jury',scope:'local'}}
  }catch{return {status:400}}
  finally{busy=false}
 }
}

