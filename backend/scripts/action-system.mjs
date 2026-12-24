import {existsSync,readdirSync,writeFileSync,readFileSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {signals} from './signals.mjs'
import {randomBytes} from 'node:crypto'
import {resolve} from 'node:path'
const dir='data/action-graph',prom='data/action-metrics'
const webPort=Number(process.env.PORT||8787)
const metricsPort=Number(process.env.DDOPS_METRICS_PORT||19090)
const target='127.0.0.1:'+webPort
const get=async url=>{
 const r=await fetch('http://127.0.0.1:'+url,{signal:AbortSignal.timeout(1800),redirect:'error'})
 if(!r.ok)throw Error('Endpoint unavailable')
 return r.json()
}
export function platform(run){
 const graph=signals(run)
 let metrics,busy=false,closing=false,edges=[],provider=[],promAt=null
 function sync(cases,dependencies){
  // Alert detail can only show an observed child operation.
  edges=dependencies.map(x=>['trace:'+x.trace,'operation:'+x.op])
 }

 let metricsEnv,lastAttempt=0,metricsIssue=null
 function startMetrics(env){
  try{launchMetrics(env)}catch{
   metricsIssue='Prometheus could not start. Check local file permissions.'
   console.warn(metricsIssue)
  }
 }
 function launchMetrics(env){
  metricsEnv=env
  if(closing||metrics||Date.now()-lastAttempt<60000)return
  lastAttempt=Date.now()
  if(!existsSync(prom)||process.env.DDOPS_PROMETHEUS==='off'||webPort!==8787&&!process.env.DDOPS_METRICS_PORT)return
  const binary=readdirSync(prom).find(f=>/^prometheus-.*windows-amd64$/.test(f))
  if(!binary||!existsSync(prom+'/'+binary+'/prometheus.exe'))return
  const token=env.FEDEX_METRICS_TOKEN||randomBytes(32).toString('hex')
  if(!env.FEDEX_METRICS_TOKEN)env.FEDEX_METRICS_TOKEN=token
  const key=resolve(prom,'scrape.key')
  writeFileSync(key,token,{mode:0o600})
  const config={global:{scrape_interval:'15s'},scrape_configs:[{job_name:'ddops-local',metrics_path:'/api/ops/metrics',follow_redirects:false,http_headers:{'X-FedEx-Service':{files:[key]}},static_configs:[{targets:[target]}]}]}
  writeFileSync(prom+'/prometheus.yml',JSON.stringify(config))
  metrics=spawn(resolve(prom,binary,'prometheus.exe'),['--config.file='+prom+'/prometheus.yml','--web.listen-address=127.0.0.1:'+metricsPort,'--storage.tsdb.path='+prom+'/store','--storage.tsdb.retention.time=1d'],{windowsHide:true,stdio:'ignore',env:{...process.env,GOMEMLIMIT:'96MiB',GOMAXPROCS:'2'}})
  metrics.on('error',()=>{metrics=null;metricsIssue='Prometheus could not start.'})
  metrics.on('exit',()=>{metrics=null;promAt=null;if(!closing)metricsIssue='Prometheus stopped. Retrying locally.'})
  }
 process.once('exit',()=>metrics?.kill())
 async function probe(){
  if(busy||closing)return
  busy=true
  try{
   if(metricsEnv&&!metrics)startMetrics(metricsEnv)
   const [local,p]=await Promise.allSettled([get('11434/api/tags'),get((metrics?metricsPort:'9090')+'/api/v1/query?query='+encodeURIComponent('timestamp(up{job="ddops-local"} == 1)'))])
   provider=(local.value?.models||[]).map(x=>x.name).filter(n=>/^[\w.:-]{1,90}$/.test(n)&&!n.includes('cloud')).slice(0,12)
   const row=p.value?.data?.result?.find(x=>x.metric?.instance===target)
   const scrape=Number(row?.value?.[1])*1000
   promAt=Math.abs(Date.now()-scrape)<45000?scrape:null
   if(promAt)metricsIssue=null
  }finally{busy=false}
 }
 return {graph,sync,probe,startMetrics,status(){const s=graph.status(),neoAt=s.readAt,fresh=s.status==='connected'&&Date.now()-neoAt<30000;return {neoAt:fresh&&!s.engine?neoAt:null,edges:fresh?edges:[],provider,promAt,metricsIssue}},close(){closing=true;graph.close();metrics?.kill()}}
}
