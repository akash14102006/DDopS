"""Development worker storage. One writer lease and a bounded checkpoint pool."""
import os
from threading import RLock
from contextlib import contextmanager
from urllib.parse import urlsplit

import psycopg
import certifi
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool
from langgraph.checkpoint.postgres import PostgresSaver
from llm_store import Row


def settings():
    if any(os.getenv(k) for k in ('DDOPS_WEB_POSTGRES','DDOPS_BOOTSTRAP_POSTGRES',
                                  'DDOPS_MIGRATION_URL','DDOPS_LLM_POSTGRES')):
        raise ValueError('Mixed database roles')
    url = os.environ['DDOPS_WORKER_POSTGRES']
    parsed = urlsplit(url)
    local = (os.getenv('DDOPS_PG_TEST')=='1' and not os.getenv('X_ZOHO_CATALYST_LISTEN_PORT')
             and parsed.hostname=='127.0.0.1')
    if (parsed.scheme not in ('postgres','postgresql') or parsed.username!='ddops_worker_app'
            or not parsed.password or not parsed.hostname or '-pooler.' in parsed.hostname
            or parsed.query or parsed.fragment):
        raise ValueError('Dedicated direct worker connection required')
    return url,dict(sslmode='disable' if local else 'verify-full',connect_timeout=5,
                    prepare_threshold=None,autocommit=True,row_factory=dict_row,
                    **({} if local else {'sslrootcert':certifi.where()}))


def verify(conn):
    conn.execute('SET search_path TO ddops_worker')
    conn.execute("SET statement_timeout='10s'")
    conn.execute("SET lock_timeout='3500ms'")
    pin = os.environ['DDOPS_WORKER_STORE_ID']
    if not pin or conn.execute('SELECT version,pin FROM installation').fetchall()!=[dict(version=1,pin=pin)]:
        raise RuntimeError('Worker database identity mismatch')
    conn.execute('SELECT 1 FROM checkpoint_migrations LIMIT 1')


def rows(cur):
    names = [col.name for col in cur.description or []]
    return lambda data: Row(zip(names,data))


class Store:
    def __init__(self):
        url,kwargs = settings()
        self.lock = RLock()
        self.writer = psycopg.connect(url,**kwargs)
        try:
            verify(self.writer)
            if not self.writer.execute('SELECT pg_try_advisory_lock(748107) AS acquired').fetchone()['acquired']:
                raise RuntimeError('Another investigation writer holds this database')
            self.pool = ConnectionPool(url,kwargs=kwargs,min_size=0,max_size=3,timeout=8,configure=verify)
            self.saver = PostgresSaver(self.pool)
        except BaseException:
            self.writer.close()
            raise

    @contextmanager
    def db(self):
        # The connection holding the lock performs every run mutation. No reconnect
        # can silently inherit the old process's authority after a failover.
        with self.lock, self.writer.transaction():
            yield Session(self.writer)

    def close(self):
        self.pool.close()
        self.writer.close()


class Session:
    def __init__(self,conn):
        self.conn=conn
        self.total_changes=0

    def execute(self,query,args=()):
        if query.startswith('INSERT OR IGNORE INTO '):
            query=query.replace('INSERT OR IGNORE INTO ','INSERT INTO ',1)+' ON CONFLICT DO NOTHING'
        if "json_type(detail,'$.receipt')" in query:
            query="""SELECT count(*) calls,
                sum((detail::jsonb #>> '{receipt,input_tokens}')::bigint) prompt,
                sum((detail::jsonb #>> '{receipt,output_tokens}')::bigint) completion,
                count(*) FILTER(WHERE detail::jsonb #>> '{receipt,output_tokens}' IS NULL) unknown
                FROM events WHERE phase='finished' AND jsonb_typeof(detail::jsonb->'receipt')='object'
                AND coalesce(detail::jsonb #>> '{receipt,model}','')!='groq/openai/gpt-oss-20b'"""
        for field in ('signal','service'):
            query=query.replace("json_extract(data,'$."+field+"')","(data::jsonb->>'"+field+"')")
        cur=self.conn.cursor(row_factory=rows)
        cur.execute(query.replace('?','%s'),args)
        if cur.description is None:
            self.total_changes+=cur.rowcount
        return cur
