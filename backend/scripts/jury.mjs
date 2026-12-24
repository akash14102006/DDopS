import {scrypt,timingSafeEqual} from 'node:crypto'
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
export function juryLogin(){
 let busy=false
 const attempts=[]
 return async function check(req){
  const now=Date.now()
  while(attempts.length&&attempts[0]<=now-60000)attempts.shift()
  if(busy||attempts.length>=5)return {status:429,retry:Math.max(1,Math.ceil((attempts[0]+60000-now)/1000))}
  attempts.push(now)
  if(req.headers['content-type']?.split(';')[0]!=='application/json')return {status:415}
  if(!/^[0-9]{1,4}$/.test(req.headers['content-length'])||Number(req.headers['content-length'])>512)return {status:413}
  busy=true
  try{
   let body=''
   for await(const chunk of req)body+=chunk
   const data=JSON.parse(body)
   const password=typeof data?.password==='string'?data.password:''
   const key=await derive(password,verifier.salt,64,settings)
   if(!timingSafeEqual(key,Buffer.from(verifier.hash,'hex'))||data?.login!=='jury')return {status:401}
   attempts.length=0
   return {status:204,user:{actor:'jury',role:'jury',scope:'local'}}
  }catch{return {status:400}}
  finally{busy=false}
 }
}

