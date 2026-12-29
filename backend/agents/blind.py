"""Offline detector regression. The child receives observations only, never expected answers."""
import json
import random
import subprocess
import sys
import time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from uuid import uuid4

def worker():
    from evidence import Event, select
    from graph import correlate
    for line in sys.stdin:
        obj=json.loads(line)
        start=time.perf_counter()
        rows,found=select([Event(**r).row() for r in obj["rows"]],obj["at"])
        packet=correlate(dict(evidence=rows,findings=[dict(x,kind=k) for k,x in found],sources={}))["packet"]
        print(json.dumps(dict(labels=sorted(k for k,_ in found),cited=sum(x["ref"] in {p["ref"] for p in packet} for _,x in found),ms=(time.perf_counter()-start)*1000)))

def suite():
    t=datetime.now(timezone.utc)
    past=(t-timedelta(minutes=5)).isoformat()
    trace=dict(signal="trace",trace_id=uuid4().hex,span_id=uuid4().hex[:16])
    cases=[
      ("01 Pipeline",dict(signal="heartbeat",due=(t-timedelta(seconds=30)).isoformat()),"heartbeat_overdue"),
      ("02 Contract",dict(trace,status=422),"client_error"),
      ("03 SQL",dict(signal="sql",trace_id=trace["trace_id"],sql_code="19",fingerprint="constraint"),"database_error"),
      ("04 GCP service",dict(signal="log",event="gcp.regional_service_unavailable",level="ERROR"),"error_log"),
      ("05 Access",dict(trace,status=403),"client_error"),
      ("06 Infrastructure",dict(signal="log",event="worker.shutdown",level="FATAL"),"error_log"),
      ("07 Dependency",dict(trace,status=503),"server_error"),
      ("08 Data quality",dict(signal="delivery",stage="delivered",customer_stage="in_transit",parcel_hash=uuid4().hex*2),"display_mismatch"),
      ("09 Application",dict(trace,status=500),"server_error")]
    tests=[]
    for group,bad,label in cases:
        for observation,expected in [(bad,[label]),(dict(trace,status=200),[])]:
            def row(item):
                return dict(id=uuid4().hex,service="evaluation",observed_at=past,**item)
            rows=[row(dict(signal="log",level="INFO",event="read")) for _ in range(12)]+[row(observation)]
            random.SystemRandom().shuffle(rows)
            tests.append((group,expected,dict(rows=rows,at=t.isoformat())))
    random.SystemRandom().shuffle(tests)
    proc=subprocess.run([sys.executable,__file__,"--worker"],input="".join(json.dumps(item)+"\n" for _,_,item in tests),
                        capture_output=True,text=True,check=True,timeout=90)
    results=[]
    for (group,truth,_),line in zip(tests,proc.stdout.splitlines(),strict=True):
        r=json.loads(line)
        results.append(dict(category=group if truth else 'Healthy controls',passed=int(r["labels"]==truth and r["cited"]==len(truth)),ms=round(r["ms"],3)))
    print(json.dumps(results))
    if any(not r["passed"] for r in results):
        raise SystemExit(1)

if __name__=="__main__":
    worker() if "--worker" in sys.argv else suite()
