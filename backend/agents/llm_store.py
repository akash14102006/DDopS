"""Single admission transaction for one workspace. A dedicated database per tenant."""
import uuid, sqlite3, json, os, time, re, math
from contextlib import closing
from datetime import datetime, timezone
from functools import lru_cache
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.trace import SpanKind, StatusCode
from opentelemetry.sdk.resources import Resource

tracer=TracerProvider(resource=Resource.create({"service.name":"ddops-llm"})).get_tracer("ddops.gateway")
DSN=os.getenv("DDOPS_LLM_POSTGRES")
ALIAS=os.getenv("DDOPS_KEY_ALIAS","Workspace")
if not re.fullmatch(r"[A-Za-z0-9 ._-]{1,32}",ALIAS) or "gsk_" in ALIAS.lower():raise ValueError("Invalid key alias")
DAYS=max(32,int(os.getenv("DDOPS_LEDGER_DAYS","90")))
BUDGET={k:float(os.environ["DDOPS_"+k.upper()+"_USD"]) if "DDOPS_"+k.upper()+"_USD" in os.environ else None for k in ("daily","monthly")}
if any(n is not None and (not math.isfinite(n) or n<0) for n in BUDGET.values()):raise ValueError("Invalid budget")
if not (DSN or (os.getenv("DDOPS_STORAGE")=="postgres" and os.getenv("DDOPS_WORKER_POSTGRES"))) and int(os.getenv("DDOPS_LLM_REPLICAS","1"))>1:
    raise RuntimeError("Shared database required")

class Row(dict):
    def __getitem__(self,k):
        return list(self.values())[k] if isinstance(k,int) else super().__getitem__(k)

class Pg:
    def __init__(self,connection=None):
        if connection is not None:
            self.db=connection
            return
        import psycopg
        def factory(cur):
            names=[col.name for col in cur.description or []]
            return lambda values:Row(zip(names,values))
        self.db=psycopg.connect(DSN,sslmode="verify-full",row_factory=factory,connect_timeout=5)
    def execute(self,sql,args=()):
        if sql=="BEGIN IMMEDIATE":
            return self.db.execute("SELECT pg_advisory_xact_lock(65434961)")
        return self.db.execute(sql.replace("?","%s"),args)
    def commit(self):self.db.commit()
    def close(self):self.db.close()

def connect(root):
    if os.getenv("DDOPS_STORAGE")=="postgres":
        from pg_worker import settings, verify
        import psycopg
        url,kwargs=settings()
        ledger=Pg(psycopg.connect(url,**kwargs))
        try:
            verify(ledger.db)
            from pg_worker import rows
            ledger.db.row_factory=rows
            ledger.db.autocommit=False
            return ledger
        except BaseException:
            ledger.db.close()
            raise
    if DSN:return Pg()
    c=sqlite3.connect(root/"groq.db",timeout=8)
    c.row_factory=sqlite3.Row
    return c

@lru_cache(None)
def migrate(root):
    if os.getenv("DDOPS_STORAGE")=="postgres":
        with closing(connect(root)) as c:
            c.execute("SELECT 1 FROM requests LIMIT 0")
        return
    with closing(connect(root)) as c:
        c.execute("BEGIN IMMEDIATE")
        c.execute("""CREATE TABLE IF NOT EXISTS requests(
            id TEXT PRIMARY KEY, at DOUBLE PRECISION, role TEXT, reserved INTEGER, status TEXT, prompt INTEGER,
            completion INTEGER,cached INTEGER, usd DOUBLE PRECISION, retry DOUBLE PRECISION, provider TEXT, limits TEXT)""")
        cols={x[0] for x in c.execute("select * from requests limit 0").description}
        fields={"http":"INTEGER","latency":"DOUBLE PRECISION","ttft":"DOUBLE PRECISION","speed":"DOUBLE PRECISION",
                "output_cap":"INTEGER","held":"DOUBLE PRECISION","finished":"DOUBLE PRECISION"}
        fields.update({k:"TEXT" for k in "run model alias vendor trace span error message metadata otel refs rates dedupe principal organization".split()})
        for k,t in fields.items():
            if k not in cols:c.execute(f"ALTER TABLE requests ADD COLUMN {k} {t}")
        if 'http' not in cols and not DSN:
            # Legacy client recorded exactly these HTTP outcomes. Never infer unknown statuses.
            c.execute("""update requests set vendor='Groq',model='openai/gpt-oss-20b',cached=nullif(cached,0),
                http=case when status like 'provider_http___%' then cast(substr(status,15) as integer)
                when status in ('responded','invalid_or_unverified') and provider is not null then 200
                when status='credential_rejected' then 401 when status='provider_denied' then 403
                when status='provider_rate_limited' then 429 end,
                rates='{"input":0.17,"cached":0.09,"output":0.36}'""")
            if (root/"runs.db").exists():
                with closing(sqlite3.connect(f"file:{(root/'runs.db').as_posix()}?mode=ro",uri=True)) as old:
                    for run,detail in old.execute("select run,detail from events where phase='finished' and json_type(detail,'$.receipt')='object'"):
                        r=json.loads(detail)["receipt"]
                        c.execute("update requests set run=?,latency=? where id=?",(run,r.get("elapsed_ms"),r.get("request_id")))
        c.execute("update requests set error=status where error is null and status not in ('responded','sending')")
        c.execute("create index if not exists req_at on requests(at)")
        c.execute("create index if not exists req_actor on requests(principal,at)")
        c.execute("create index if not exists req_org on requests(organization,at)")
        c.execute("create index if not exists req_run on requests(run)")
        c.execute("create unique index if not exists req_once on requests(dedupe)")
        c.commit()

def begin(c):
    c.execute("BEGIN IMMEDIATE")
    c.execute("delete from requests where at<?",(time.time()-DAYS*86400,))
    c.execute("update requests set status='interrupted' where status='sending' and at<?",(time.time()-300,))

def windows(now):
    dt=datetime.fromtimestamp(now,timezone.utc)
    return int(now//86400)*86400,dt.replace(day=1,hour=0,minute=0,second=0,microsecond=0).timestamp()

def usage_windows(c,now,cap,requested=None,scope=None):
    """The dashboard and the atomic admission transaction use the same accounting."""
    day,_=windows(now)
    result={}
    params=[min(day,now-18000)]
    where=""
    if scope:
        column,value=scope
        if column not in ("principal","organization"):raise ValueError("Invalid quota scope")
        where=" AND "+column+"=?"
        params.append(value)
    data=c.execute("""select at,prompt,completion,reserved,output_cap from requests
        where vendor='Groq' and at>=?"""+where+" order by at,id",params).fetchall()
    for name,period,rkey,tkey in [('minute',60,'rpm','tpm'),('five_hour',18000,'rp5h','tp5h'),('daily',None,'rpd','tpd')]:
        cut=now-period if period else day
        subset=[r for r in data if (r['at']>cut if period else r['at']>=cut)]
        limits=[cap.get(rkey,cap['rpd']),cap.get(tkey,cap['tpd'])]
        if name=='minute':
            limits.extend([cap.get('itpm',cap['tpm']),cap.get('otpm',cap['tpm'])])
        amounts=[]
        held=actual=unknown=0
        for row in subset:
            if row['prompt'] is None or row['completion'] is None:
                total=row['reserved']
                out=row['output_cap'] if row['output_cap'] is not None else total
                inp=total-out if row['output_cap'] is not None else total
                held+=total
                unknown+=1
            else:
                inp,out=row['prompt'],row['completion']
                total=inp+out
                actual+=total
            amounts.append([1,total,inp,out])
        used=[sum(a[i] for a in amounts) for i in range(len(limits))]
        release=(subset[0]['at']+period if subset else None) if period else day+86400
        result[name]=dict(requests=used[0],tokens=actual,held=held,unknown=unknown,
            request_cap=limits[0],token_cap=limits[1],remaining_requests=max(0,limits[0]-used[0]),
            remaining_tokens=max(0,limits[1]-used[1]),next_release=release)
        if requested:
            need=requested[:len(limits)]
            if any(a>b for a,b in zip(need,limits)):return name+"_limit",0
            def fits():return all(a+b<=limit for a,b,limit in zip(used,need,limits))
            if not fits():
                if period:
                    for row,part in zip(subset,amounts):
                        used=[a-b for a,b in zip(used,part)]
                        release=row["at"]+period
                        if fits():break
                return name+"_limit",max(1,math.ceil(release-now))
    return None if requested else result

def admit(c,key,role,budget,cap,prices,run,meta):
    begin(c)
    now=time.time()
    if isinstance(c,Pg):now=float(c.execute("select extract(epoch from clock_timestamp())").fetchone()[0])
    day,month=windows(now)
    out=meta.get("output_cap",0)
    held=((budget-out)*prices["input"]+out*prices["output"])/1e6
    if run and c.execute("select id from requests where dedupe=?",(run+":"+role,)).fetchone():
        return "duplicate_prevented",0
    if c.execute("select count(*) from requests where status='sending'").fetchone()[0]>=cap.get("concurrency",2):
        return "concurrency_limit",5
    pause=c.execute("select max(retry) from requests where vendor='Groq'").fetchone()[0]
    if pause and pause>now:return "provider_rate_limited",math.ceil(pause-now)
    last=c.execute("select limits,at from requests where vendor='Groq' and limits is not null and limits<>'{}' order by at desc limit 1").fetchone()
    if last:
        headers=json.loads(last[0])
        for resource,amount,period in [('requests',1,86400),('tokens',budget,60)]:
            remaining=headers.get('x-ratelimit-remaining-'+resource,'')
            if remaining.isdigit() and int(remaining)<amount and last[1]+period>now:
                reset=headers.get('x-ratelimit-reset-'+resource,'')
                duration=sum(float(n)*{'ms':.001,'s':1,'m':60,'h':3600,'d':86400}[unit] for n,unit in re.findall(r'([0-9.]+)(ms|s|m|h|d)',reset))
                wait=last[1]+(duration or period)-now
                if wait>0:return "provider_rate_limited",math.ceil(wait)
    cap=cap.copy()
    if last:
        for k,field in [('tpm','tokens'),('rpd','requests')]:
            value=headers.get('x-ratelimit-limit-'+field,'')
            if value.isdigit():cap[k]=min(cap[k],int(value))
    blocked=usage_windows(c,now,cap,[1,budget,budget-out,out])
    if blocked:return blocked
    quota=meta.get('quota') or {}
    for name,field in [('USER','principal'),('ORG','organization')]:
        if not quota.get(field):continue
        scoped={k:min(v,int(os.getenv('DDOPS_'+name+'_'+k.upper(),v))) for k,v in cap.items()}
        blocked=usage_windows(c,now,scoped,[1,budget,budget-out,out],(field,quota[field]))
        if blocked:return name.lower()+"_"+blocked[0],blocked[1]
    if run:
        used=c.execute("select coalesce(sum(coalesce(prompt+completion,reserved)),0) from requests where run=?",(run,)).fetchone()[0]
        if used+budget>cap["run_tokens"]:return "investigation_limit",0
    for name,cut in [('daily',day),('monthly',month)]:
        if BUDGET[name] is None:continue
        used=c.execute("select coalesce(sum(coalesce(usd,held,reserved*?)),0) from requests where vendor='Groq' and at>=?",(max(prices.values())/1e6,cut)).fetchone()[0]
        if used+held>BUDGET[name]:return name+"_budget",0
    c.execute("""insert into requests(id,at,role,reserved,status,vendor,run,model,alias,output_cap,held,refs,rates,dedupe)
      values(?,?,?,?,'sending','Groq',?,?,?,?,?,?,?,?)""",(key,now,role,budget,run,meta.get('model'),ALIAS,out,held,
        json.dumps(meta.get('refs',[])),json.dumps(prices),run+":"+role if run else None))
    c.execute("update requests set principal=?,organization=? where id=?",(quota.get("principal"),quota.get("organization"),key))
    c.commit()
    return None,0


def new_span(key,role,run,model):
    span=tracer.start_span("chat "+model,kind=SpanKind.CLIENT,attributes={
        "gen_ai.operation.name":"chat","gen_ai.request.model":model,"ddops.agent":role,
        "ddops.request":key,"ddops.investigation":run or ""})
    span.add_event("request.started")
    return span

def finish(c,key,result,span,code=None,limits=None,pause=None,error=None,message=None,metadata=None,speed=None):
    r=result.get("receipt") or {}
    ctx=span.get_span_context()
    state=result.get('status','unknown')
    if state!='responded':
        span.set_status(StatusCode.ERROR)
        error=error or state
    for field,attr in [('input_tokens','gen_ai.usage.input_tokens'),('output_tokens','gen_ai.usage.output_tokens')]:
        if r.get(field)!=None:span.set_attribute(attr,int(r[field]))
    span.add_event("request.finished",{"outcome":state})
    span.end()
    c.execute("""update requests set status=?,prompt=?,completion=?,cached=?,usd=?,retry=?,provider=?,limits=?,
        http=?,latency=?,error=?,message=?,metadata=?,speed=?,trace=?,span=?,otel=?,finished=? where id=?""",
        (state,r.get('input_tokens'),r.get('output_tokens'),r.get('cached_tokens'),r.get('estimated_usd'),pause,
         r.get('provider_id'),json.dumps(limits or {}),code,r.get('elapsed_ms'),error,message,metadata,speed,
         f"{ctx.trace_id:032x}",f"{ctx.span_id:016x}",span.to_json(),time.time(),key))
    c.commit()

def local(invoke,db,model,role,run,refs):
    key=uuid.uuid4().hex
    with closing(db()) as c:
        begin(c)
        vendor='Embedded' if model=='embedded-qwen' else 'Ollama'
        if run and c.execute("select id from requests where dedupe=?",(run+':'+role,)).fetchone():
            return dict(status='duplicate_prevented')
        c.execute("""insert into requests(id,at,model,vendor,run,role,status,dedupe,refs)
            values(?,?,?,?,?,?,'sending',?,?)""",(key,time.time(),model,vendor,run,role,run+':'+role if run else None,json.dumps(refs)))
        c.commit()
        span=new_span(key,role,run,model)
        start=time.monotonic()
        try:result=invoke()
        except Exception as exc:result=dict(status="unavailable_or_invalid",error_type=type(exc).__name__)
        r=result.setdefault("receipt",{})
        r.update(role=role,model=model,request_id=key,elapsed_ms=round((time.monotonic()-start)*1000))
        finish(c,key,result,span,r.get('http'),error=result.get('error_type'))
        return result

