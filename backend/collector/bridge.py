"""Durable, single-consumer spool for sanitized alert envelopes. No automatic remediation."""
import argparse
import json
import os
import random
import sqlite3
import time
from datetime import datetime
from urllib.parse import urlsplit

import httpx


def endpoint(base):
    url = urlsplit(base)
    if url.username or url.password or url.query or url.fragment or not url.hostname:
        raise ValueError("Invalid endpoint")
    if url.scheme != 'https' and not (url.scheme == 'http' and url.hostname in ('127.0.0.1', 'localhost', '::1')):
        raise ValueError("Use HTTPS or loopback")
    return base.rstrip('/')


def fetch(client, url, *, params=None, headers=None, body=None):
    method = 'GET' if body is None else 'POST'
    with client.stream(method, url, params=params, headers=headers, json=body) as r:
        r.raise_for_status()
        data = bytearray()
        for chunk in r.iter_bytes(32768):
            data.extend(chunk)
            if len(data) > 2_000_000:
                raise ValueError('Upstream reply too large')
        return json.loads(data)


def collect(client, alert, config):
    """Rules are operator-controlled. No query, URL or token comes from the alert."""
    b = dict(alert, evidence=list(alert.get('evidence', [])))
    ts = b['at'] / 1000
    for i, spec in enumerate(config.get('sources', [])):
        if spec['service'] != b['service']:
            continue
        base = endpoint(spec['url'])
        headers = {'Accept': 'application/json'}
        if spec.get('token_env'):
            headers['Authorization'] = 'Bearer ' + os.environ[spec['token_env']]
        kind = spec['kind']

        def add(t, k, code, detail, **fields):
            b['evidence'].append(dict(id=f'src{i}-{len(b["evidence"])}', service=b['service'],
                                      at=int(t), kind=k, code=code, detail=detail, **fields))
        if kind == 'prometheus':
            result = fetch(client, base + '/api/v1/query_range', headers=headers, params={
                'query': spec['query'], 'start': ts-60*(min(48, max(2,spec.get('points',16)))-1), 'end': ts, 'step': 60})
            series = result['data']['result']
            if len(series) > 1:
                raise ValueError('Expected a single aggregate series')
            if series:
                for stamp, value in series[0]['values'][-min(48,max(2,spec.get('points',16))):]:
                    add(float(stamp)*1000, 'metric', spec['code'], 'Prometheus aggregate',
                        value=float(value), mean=spec['mean'], sd=spec['sd'])
        elif kind == 'loki':
            result = fetch(client, base + '/loki/api/v1/query_range', headers=headers, params={
                'query': spec['query'], 'start': (b['at']-900000)*1000000,
                'end': b['at']*1000000, 'limit': 20})
            for series in result['data']['result']:
                for stamp, line in series['values']:
                    if spec['contains'] and spec['contains'] in line:
                        add(int(stamp)//1000000, 'log', spec['code'], 'Matched approved log pattern')
        elif kind == 'tempo':
            result = fetch(client, base+'/api/search', headers=headers, params={
                'q': spec['query'], 'start': int(ts)-900, 'end': int(ts), 'limit': 10})
            for trace in result['traces'][:10]:
                if trace['durationMs'] >= spec['duration_ms']:
                    add(int(trace['startTimeUnixNano'])//1000000, 'trace', spec['code'],
                        f"Trace duration {int(trace['durationMs'])} ms")
        elif kind == 'github':
            result = fetch(client, base+'/repos/'+spec['repository']+'/deployments',
                           headers=headers, params={'environment': spec['environment'], 'per_page': 15})
            for change in result:
                stamp = datetime.fromisoformat(change['created_at']).timestamp()
                if ts-3600 <= stamp <= ts:
                    add(stamp*1000, 'change', 'deployment', 'Deployment record '+str(change['sha'])[:12])
        else:
            raise ValueError('Unexpected source')
    if len(b['evidence']) > 120:
        raise ValueError('Split the source window or reduce matching streams')
    if config.get("analytics"):
        from analysis import enrich
        b=enrich(b)
    return b


class Spool:
    def __init__(self, path):
        self.db = sqlite3.connect(path, timeout=10)
        self.db.row_factory = sqlite3.Row
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.execute("""CREATE TABLE IF NOT EXISTS jobs (
            id TEXT PRIMARY KEY, raw TEXT NOT NULL, frozen TEXT, state TEXT DEFAULT 'pending',
            attempts INTEGER DEFAULT 0, due REAL DEFAULT 0, reason TEXT, incident TEXT)""")

    def enqueue(self, payload):
        raw = json.dumps(payload, sort_keys=True, allow_nan=False)
        if len(raw.encode()) > 96000 or not payload['external_id']:
            raise ValueError('Invalid envelope')
        with self.db:
            self.db.execute('INSERT OR IGNORE INTO jobs(id,raw) VALUES(?,?)', (payload['external_id'], raw))
            if self.db.execute('SELECT raw FROM jobs WHERE id=?', (payload['external_id'],)).fetchone()[0] != raw:
                raise ValueError('ID already enqueued with different content')

    def once(self, client, config):
        now = time.time()
        with self.db:
            row = self.db.execute("""UPDATE jobs SET due=?, attempts=attempts+1 WHERE id=(
              SELECT id FROM jobs WHERE state='pending' AND due<=? ORDER BY due,rowid LIMIT 1)
              RETURNING *""", (now+300, now)).fetchone()
        if row is None:
            return False
        job = row['id']
        try:
            if config.get('tracking_feed') or config.get('delivery_feed'):
                raise ValueError('Monitoring only. Shipment writes are disabled.')
            if row['frozen']:
                body = json.loads(row['frozen'])
            else:
                body = collect(client, json.loads(row['raw']), config)
                frozen = json.dumps(body, allow_nan=False)
                with self.db:
                    self.db.execute('UPDATE jobs SET frozen=? WHERE id=?', (frozen, job))
            headers = {'X-DDOps-Key': os.environ['DDOPS_KEY']}
            if os.getenv('DDOPS_SITE_ACCESS'):
                headers['OAI-Sites-Authorization'] = 'Bearer '+os.environ['DDOPS_SITE_ACCESS']
            result = fetch(client, endpoint(config['target'])+'/api/ingest', headers=headers, body=body)
            with self.db:
                self.db.execute("UPDATE jobs SET state='sent',reason=NULL,incident=? WHERE id=?", (result['id'], job))
        except (httpx.HTTPError, KeyError, ValueError, TypeError, IndexError, RuntimeError, ImportError) as exc:
            status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else 0
            retry = (isinstance(exc, httpx.TransportError) or status in (408,429) or status>=500)
            state = 'pending' if retry and row['attempts'] < 6 else 'dead'
            reason = type(exc).__name__+' '+str(status)
            with self.db:
                self.db.execute('UPDATE jobs SET state=?,reason=?,due=? WHERE id=?',
                                (state,reason,time.time()+2**row['attempts']+random.random(),job))
        return True


def main():
    os.umask(0o077)
    p = argparse.ArgumentParser()
    p.add_argument('command',choices=['enqueue','worker','status','retry','once'])
    p.add_argument('value',nargs='?')
    p.add_argument('--config',default='examples/collector.json')
    p.add_argument('--db',default='queue.sqlite')
    args = p.parse_args()
    spool = Spool(args.db)
    if args.command=='enqueue':
        with open(args.value,encoding='utf-8') as f:
            spool.enqueue(json.load(f))
    elif args.command=='status':
        for row in spool.db.execute("SELECT state,reason,CASE WHEN incident IN ('pending','matched') THEN incident END AS observation,count(*) AS total FROM jobs GROUP BY state,reason,observation"):
            print(dict(row))
    elif args.command=='retry':
        with spool.db:
            spool.db.execute("UPDATE jobs SET state='pending',attempts=0,due=0 WHERE id=? AND state='dead'", (args.value,))
    else:
        with open(args.config,encoding='utf-8') as f:
            config=json.load(f)
        with httpx.Client(timeout=10,follow_redirects=False,trust_env=False) as client:
            while True:
                busy=spool.once(client,config)
                if args.command=='once':
                    break
                if not busy:
                    time.sleep(1)


if __name__ == '__main__':
    main()
