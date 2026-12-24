from pathlib import Path
import subprocess,os,shutil,tempfile,secrets,socket,time,urllib.request,json
home=Path.cwd()
with tempfile.TemporaryDirectory() as tmp:
 with socket.socket() as s:
  s.bind(('127.0.0.1',0));port=s.getsockname()[1]
 origin='http://127.0.0.1:'+str(port)
 store='.verify-'+secrets.token_hex(8)
 shutil.copytree(home/'drizzle',Path(tmp)/'drizzle')
 env=dict(PATH=os.environ['PATH'],DDOPS_STORE=store,PORT=str(port))
 proc=subprocess.Popen(['node',str(home/'scripts/server.mjs')],cwd=tmp,env=env,stdout=subprocess.PIPE,text=True)
 try:
  while 'listening' not in proc.stdout.readline():assert proc.poll() is None
  key=(Path(tmp)/'data/sign-in.txt').read_text().split('#login=')[1].strip()
  client=urllib.request.build_opener(urllib.request.ProxyHandler({}))
  def read(path):
   return json.load(client.open(urllib.request.Request(origin+path,headers={'Authorization':'Bearer '+key}),timeout=12))
  assert read('/api/observer/summary')['state']=='No data'
  read('/readyz')
  for i in range(9):
   v=read('/api/observer/summary')
   print(i,v['state'],len(v['traces']),v.get('volume',{}).get('total'),flush=True)
   assert len(v['traces'])==1
   if i<8:time.sleep(15.1)
  assert v['state']=='Stale' and v['volume']['total']==1
 finally:
  proc.terminate()
  out=proc.communicate(timeout=8)[0]
  print('Zero FedEx calls at shutdown', '"scheduler":"stopped","calls":0' in out)
  shutil.rmtree(home/'observer'/store,ignore_errors=True)
