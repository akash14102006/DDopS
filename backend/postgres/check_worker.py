"""Isolated LangGraph acceptance check across two independent Python processes."""
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

assert urlsplit(os.environ['DDOPS_WORKER_POSTGRES']).hostname=='127.0.0.1'
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'agents'))
from fastapi.testclient import TestClient
import server
from pg_worker import Store
from evidence import stamp

path=Path(os.environ['DDOPS_HOME'])/'thread'
if sys.argv[1]=='start':
    path.write_text(uuid4().hex,encoding='ascii')
run=path.read_text(encoding='ascii')
url='/runs/'+run
try:
    Store()
    raise AssertionError('Second concurrent writer admitted')
except RuntimeError as exc:
    assert 'Another investigation writer' in str(exc)
with TestClient(server.app,headers={'Authorization':'Bearer '+server.token}) as browser:
    assert browser.get('/health').status_code==200
    if sys.argv[1]=='start':
        trace=uuid4().hex
        row=dict(service='isolated',signal='trace',id=uuid4().hex,observed_at=stamp(),
                 trace_id=trace,span_id=trace[:16],status=503,ms=5)
        data=dict(id=run,kind='auto',question='Inspect the isolated failure',records=[row],sources={},as_of=stamp())
        for _ in range(2):
            assert browser.post('/host',json=data).status_code==202
        assert 'awaiting_review' in browser.get(url+'/stream').text
    else:
        assert browser.get(url).json()['state']=='awaiting_review'
        decision=dict(reviewer='reviewer',choice='reject',reason='Isolated test')
        assert browser.post(url+'/review',json=decision).status_code==202
        assert 'reject' in browser.get(url+'/stream').text
        assert browser.post(url+'/review',json=decision).status_code==409
        assert browser.get(url).json()['state']=='reject'
        assert len(browser.get('/runs').json())==1
        events=browser.get(url+'/history').json()
        assert sum(e['node']=='reporter' and e['phase']=='finished' for e in events)==1
server.store.close()
