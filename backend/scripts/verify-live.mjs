// Inspect only the running server. Never bypass its switch or start another carrier process.
if(process.env.FEDEX_ENABLED!=='true'){console.log('FedEx disabled');process.exit(0)}
const origin='http://127.0.0.1:'+Number(process.env.PORT||8787)
const key=process.env.FEDEX_METRICS_TOKEN
if(!key)throw Error('A read-only metrics key is required.')
const response=await fetch(origin+'/api/ops/metrics',{headers:{'X-FedEx-Service':key},redirect:'error',signal:AbortSignal.timeout(5000)})
if(!response.ok)throw Error('Metrics unavailable')
console.log((await response.text()).split('\n').filter(line=>line.startsWith('ddops_fedex_')).join('\n'))
