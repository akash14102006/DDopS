import {argon2,randomBytes,createCipheriv,createDecipheriv,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {TOTP,Secret} from 'otpauth'
import * as oidc from 'openid-client'
import {readFile} from 'node:fs/promises'

export function check(ok,message='Access denied',status=403){
 if(!ok)throw Object.assign(Error(message),{status})
}
export function address(value){
 check(typeof value==='string'&&value.length<=254&&/^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(value),'Use a valid email address.',400)
 return value.toLowerCase()
}
let active=0
export async function password(text,prior){
 check(typeof text==='string'&&text.length<=512,'Invalid password',400)
 const message=text.normalize('NFC')
 if(prior===undefined){
  const normalized=message.toLowerCase().trim()
  const weak=/^(password|letmein|qwerty|welcome|123456|ddops|iloveyou|admin|changeme|correct horse battery staple)[\W\d_]*$/.test(normalized)||/^(.{1,8})\1+$/.test(normalized)
  const list=process.env.DDOPS_BLOCKLIST
  check([...message].length>=15&&!weak&&(!list||!(await readFile(list,'utf8')).toLowerCase().split(/\r?\n/).includes(normalized)),'Use at least 15 characters and avoid common passwords.',422)
 }
 check(active<2,'Password service busy. Retry shortly.',429)
 active++
 try{
  const [salt,hash]=(prior||'').split('.')
  const nonce=salt?Buffer.from(salt,'hex'):randomBytes(16)
  const raw=await promisify(argon2)('argon2id',{message,nonce,parallelism:1,memory:32768,passes:3,tagLength:32})
  return prior===undefined?nonce.toString('hex')+'.'+raw.toString('hex'):!!hash&&timingSafeEqual(raw,Buffer.from(hash,'hex'))
 }finally{active--}
}
export function mfa(key){
 const k=Buffer.from(key||'','base64')
 if(k.length!==32)return null
 function open(id,box){
  const b=Buffer.from(box,'base64'),d=createDecipheriv('aes-256-gcm',k,b.subarray(0,12))
  d.setAAD(Buffer.from(id))
  d.setAuthTag(b.subarray(12,28))
  return new TOTP({secret:Secret.fromBase32(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString())})
 }
 return {create(id){
  const seed=new Secret({size:20}).base32,iv=randomBytes(12),c=createCipheriv('aes-256-gcm',k,iv)
  c.setAAD(Buffer.from(id))
  const body=Buffer.concat([c.update(seed),c.final()])
  return {seed,box:Buffer.concat([iv,c.getAuthTag(),body]).toString('base64')}
 },step(id,box,token){
  const timestamp=Date.now(),delta=open(id,box).validate({token,timestamp,window:1})
  return delta===null?0:Math.floor(timestamp/30000)+delta
 }}
}
export function google(env,origin){
 if(!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET)return
 const callback=origin+'/api/account/callback'
 async function config(){
  const c=await oidc.discovery(new URL('https://accounts.google.com'),env.GOOGLE_CLIENT_ID,env.GOOGLE_CLIENT_SECRET)
  oidc.enableNonRepudiationChecks(c)
  return c
 }
 return {async begin(state,verifier,nonce){
  return oidc.buildAuthorizationUrl(await config(),{redirect_uri:callback,scope:'openid email',state,nonce,
   code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256',prompt:'select_account'}).href
 },async finish(url,row,state){
  const t=await oidc.authorizationCodeGrant(await config(),url,{expectedState:state,expectedNonce:row.nonce,pkceCodeVerifier:row.verifier,idTokenExpected:true})
  const c=t.claims()
  check(c?.email_verified===true&&typeof c.sub==='string'&&!!c.sub)
  return {email:address(c.email),sub:c.sub}
 }}
}
