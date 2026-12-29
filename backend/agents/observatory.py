"""Read-only projection of the gateway ledger, exclusive to the authenticated local admin."""
from collections import defaultdict
from contextlib import closing
from datetime import datetime,timezone
import time,math,json,re
import groq_client as g
from llm_store import windows,BUDGET,DAYS

def date(ts):
    return datetime.fromtimestamp(ts,timezone.utc)

def records(c,where="",args=()):
    for row in c.execute("select * from requests "+where,args):
        d=dict(row)
        for k in ('limits','refs','metadata','otel','rates'):
            d[k]=json.loads(d[k]) if d[k] else None
        for k in ('reserved','dedupe','held','output_cap','principal','organization'):d.pop(k,None)
        d['failed']=d['status'] not in ('responded','sending')
        d['total']=d['inputCost']=d['outputCost']=None
        if d['prompt'] is not None and d['completion'] is not None:
            d['total']=d['prompt']+d['completion']
            if d['rates']:
                rates=d['rates']
                h=d['cached'] or 0
                d['inputCost']=((d['prompt']-h)*rates['input']+h*rates['cached'])/1e6
                d['outputCost']=d['completion']*rates['output']/1e6
        yield d

def summary(rows):
    count=len(rows)
    def total(key):
        nums=[r[key] for r in rows if r[key]!=None]
        return sum(nums) if nums else None
    def prop(n):return round(n*100/count,2) if count else None
    ok=sum(x['status']=='responded' for x in rows)
    bad=sum(x['failed'] for x in rows)
    unknown=sum(x['total']==None for x in rows)
    times=sorted(r['latency'] for r in rows if r['latency']!=None)
    def pct(q):return times[math.ceil(q*len(times))-1] if times else None
    http=[r['http'] for r in rows if r['http']!=None]
    by_model=defaultdict(int)
    for r in rows:by_model[r["model"]]+=1
    codes={str(k):http.count(k) for k in set(http)}
    errors=sum(code>=400 for code in http)
    def avg(k):
        vals=[r[k] for r in rows if r[k]!=None]
        return round(sum(vals)/len(vals),2) if vals else None
    events=[]
    for r in rows:
        if r['finished'] or r['status']=='sending':
            events.append((r['at'],1))
            if r['finished']:events.append((r['finished'],-1))
    peak=None
    current=0
    for _,delta in sorted(events):
        current+=delta
        peak=max(peak or 0,current)
    return dict(models=by_model,n=count,ok=ok,bad=bad,unknown=unknown,rateLimited=codes.get("429",0),codes=codes,
        httpOk=round(100*sum(200<=v<300 for v in http)/len(http),2) if http else None,
        httpFail=round(100*errors/len(http),2) if http else None,
        timeout=prop(sum(r['status']=='timeout' for r in rows)),peak=peak,
        p50=pct(.5),p95=pct(.95),p99=pct(.99),ttft=avg("ttft"),speed=avg("speed"),
        **{k:total(k) for k in ['prompt','completion','total','cached','inputCost','outputCost','usd']})

def group(rows,key):
    result=defaultdict(list)
    for r in rows:result[key(r)].append(r)
    return [dict(label=k,**summary(v)) for k,v in sorted(result.items(),reverse=True)]

def query(q):
    now=time.time()
    with closing(g.ledger()) as c:
        if q.get("version"):
            row=c.execute("select count(*) n,max(at) a,max(finished) b from requests").fetchone()
            return list(dict(row).values())
        if q.get('id'):
            return next(records(c,"where id=?",(str(q['id']),)),None)
        start=float(q.get("start",now-86400))
        end=min(now+.001,float(q.get("end",now+.001)))
        if not 0<=start<end or end-start>366*86400:raise ValueError("Range")
        day,month=windows(now)
        base=list(records(c,"where at>=? and at<? order by at desc",(min(start,month),now+.001)))
        keys=('model','alias','role','http','run','vendor')
        options={k:sorted({str(x[k]) for x in base if x[k]!=None}) for k in keys}
        def match(r):
            for k in keys:
                if q.get(k) and str(r.get(k))!=str(q[k]):return False
            if q.get('errors') and not r['failed']:return False
            if q.get('search'):
                return str(q['search']).casefold()[:150] in ' '.join(str(r[k]) for k in (*keys,'provider','trace','message','id','status','error')).casefold()
            return True
        filtered=[r for r in base if match(r)]
        rows=[r for r in filtered if start<=r['at']<end]
        sort=q.get('sort','at')
        if sort not in (*keys,'at','status','ttft','latency','prompt','completion','total','usd','id','provider','trace','error'):raise ValueError('Sort')
        rows.sort(key=lambda x:(x[sort]!=None,x[sort]),reverse=q.get("desc",True))
        offset=max(0,int(q.get('offset',0)))
        size=min(500,max(1,int(q.get('size',20))))
        logs=[{k:v for k,v in x.items() if k not in ('otel','metadata','refs','rates','limits')} for x in rows[offset:offset+size]]
        if q.get('export'):return dict(logs=logs,n=len(rows))
        bins=86400 if q.get("daily") else 60
        groups={key:group(rows,lambda r:r[key] or 'N/A') for key in ('model','role','run','alias')}
        for period,fmt in [('day','%Y-%m-%d'),('week','%G-W%V'),('month','%Y-%m')]:
            groups[period]=group(rows,lambda r:date(r['at']).strftime(fmt))
        known=[x for x in groups["run"] if x["label"]!='N/A' and x["total"]!=None and not x["unknown"]]
        totals=summary(rows)
        totals['avgRun']=round(sum(x["total"] for x in known)/len(known),1) if known else None
        limits=next((x['limits'] for x in base if x['vendor']=='Groq' and x['limits']),{})
        return dict(logs=logs,options=options,usage=g.usage(),summary=totals,start=start,end=end,now=now,
            bins=bins,series=group(rows,lambda r:int(r['at']//bins)*bins),groups=groups,
            today=summary([r for r in rows if r['at']>=day]),month=summary([r for r in rows if r['at']>=month]),
            budgets=BUDGET,caps=g.CAP,provider=limits,retention=DAYS,
            spent={k:summary([r for r in base if r['at']>=ts and r['vendor']=='Groq']) for k,ts in [('daily',day),('monthly',month)]})

