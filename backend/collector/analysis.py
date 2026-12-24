"""Additional measurements, never independent confirmation of an incident."""
from collections import defaultdict, Counter
import math
import warnings
from itertools import combinations

import networkx as nx
import numpy as np
import pandas as pd
from drain3 import TemplateMiner
from drain3.template_miner_config import TemplateMinerConfig
from prophet import Prophet
from sklearn.ensemble import IsolationForest
from statsmodels.tsa.stattools import grangercausalitytests, adfuller
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
import os


def configure_tracing():
    provider = TracerProvider()
    if os.getenv('OTEL_EXPORTER_OTLP_TRACES_ENDPOINT'):
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
        provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    return provider


_provider = configure_tracing()
tracer = _provider.get_tracer('ddops.collector')


def predictability(driver, target, lags=2):
    df = pd.concat([target, driver], axis=1, join='inner').dropna().sort_index()
    if len(df)<35 or df.index.to_series().diff().dropna().nunique()!=1:
        return None
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            for i in [0,1]:
                if adfuller(df.iloc[:,i],maxlag=2,autolag=None)[1] > .05:
                    return None
            tests = grangercausalitytests(df.to_numpy(),maxlag=lags)
            p = min(test[0]['ssr_ftest'][1] for test in tests.values())
            return min(1., float(p)*lags)
    except (ValueError, np.linalg.LinAlgError, RuntimeError):
        return None


def forecast(series):
    series=series.sort_index()
    if len(series)<24 or not series.index.is_unique or series.nunique()<3:
        return None
    frame=pd.DataFrame({'ds':pd.to_datetime(series.index,unit='ms'),'y':series.to_numpy()})
    model=Prophet(daily_seasonality=False,weekly_seasonality=False,yearly_seasonality=False,
                  n_changepoints=3,uncertainty_samples=0)
    model.fit(frame.iloc[:-1],seed=19)
    predicted=model.predict(frame[['ds']])['yhat'].to_numpy()
    err=np.abs(frame.y.to_numpy()[:-1]-predicted[:-1])
    scale=max(float(np.quantile(err,.95)),1.e-8)
    return round(float(predicted[-1]),3),bool(abs(series.iloc[-1]-predicted[-1])>2*scale)


def sample_spans(spans, threshold=1000):
    # Keep the full trace if any span failed or exceeded the threshold.
    keep={s['trace_id'] for s in spans if s['error'] or s['duration_ms']>=threshold}
    return [s for s in spans if s['trace_id'] in keep]


@tracer.start_as_current_span('investigate.signals')
def enrich(alert):
    out=dict(alert,evidence=list(alert['evidence']))
    at=alert['at']
    service=alert['service']
    series=defaultdict(dict)
    paths=defaultdict(list)
    logs=[]
    used={e['id'] for e in out['evidence']}
    def note(code, text):
        if len(out['evidence'])>=120:
            return
        n=len(out['evidence'])
        while 'analysis-'+str(n) in used:
            n+=1
        ref='analysis-'+str(n)
        used.add(ref)
        out['evidence'].append(dict(id=ref,kind='analysis',code=code,service=service,at=at,detail=text[:350]))
    for e in alert['evidence']:
        if e['kind']=='journey':
            paths[e['shipment']].append((e['at'],e['service']))
        if e['service']!=service or e['at']>at:
            continue
        if e['kind']=='metric' and math.isfinite(e['value']):
            series[e['code']][e['at']]=e['value']
        if e['kind']=='log':
            logs.append(e)
    graph=nx.DiGraph()
    for events in paths.values():
        route=[svc for _,svc in sorted(events)]
        graph.add_edges_from(zip(route,route[1:]))
    if service in graph:
        note('dependencies',f'{len(nx.descendants(graph,service))} downstream services appear in the observed journeys. Reachability alone does not imply failure.')
    if logs:
        config=TemplateMinerConfig()
        config.profiling_enabled=False
        miner=TemplateMiner(config=config)
        groups=Counter(miner.add_log_message(e['detail'])['cluster_id'] for e in logs)
        note('templates',f'{len(logs)} log events form {len(groups)} templates. The most common pattern appears {max(groups.values())} times.')
        recent=sum(at-e['at']<300000 for e in logs)
        previous=sum(300000<=at-e['at']<600000 for e in logs)
        note('frequency',f'{recent} log events in the last five minutes compared with {previous} in the previous five.')
    df={k:pd.Series(v,dtype=float).sort_index() for k,v in list(series.items())[:4]}
    for code, seq in df.items():
        if len(seq)<24 or seq.nunique()<3:
            continue
        with tracer.start_as_current_span('investigate.forecast'):
            prediction=forecast(seq)
            if prediction:
                expected,unusual=prediction
                deviation='an unusual departure' if unusual else 'within the historical error range'
                note('prophet',f'{code.replace("_"," ")} measured {seq.iloc[-1]:.2f} against a trend estimate of {expected:.2f}, {deviation}.')
            y=seq.to_numpy()
            features=np.column_stack([y[1:],np.diff(y)])
            forest=IsolationForest(n_estimators=64,random_state=31,contamination='auto',n_jobs=1)
            forest.fit(features[:-1])
            label='unusual' if forest.predict(features[-1:])[0]<0 else 'typical'
            note('isolation',f'The latest {code.replace("_"," ")} reading and its change look {label} compared with earlier measurements.')
    for x,y in list(combinations(df.keys(),2))[:1]:
        adj=predictability(df[x].iloc[:-1],df[y].iloc[:-1])
        if adj is not None:
            msg='adds predictive information for' if adj<.05 else 'does not show a reliable lead over'
            note('granger',f'{x.replace("_"," ")} {msg} {y.replace("_"," ")} in this sample (adjusted p = {adj:.4f}). This is not proof of cause.')
    return out
