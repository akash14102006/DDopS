"""Operator-only bootstrap for a fresh, isolated development database."""
import os
import re
from pathlib import Path

import psycopg
import certifi
from psycopg import sql
from psycopg.rows import dict_row
from langgraph.checkpoint.postgres import PostgresSaver

ROOT = Path(__file__).resolve().parent


def initialize(url, web_id, worker_id, local=False):
    # Neither service role can own its schema or create/alter tables.
    if not all(re.fullmatch('[0-9a-f]{32}', x) for x in (web_id, worker_id)):
        raise ValueError('Both installation pins are required')
    if local and '@127.0.0.1:' not in url:
        raise ValueError('Loopback required')
    with psycopg.connect(url, sslmode='disable' if local else 'verify-full', connect_timeout=10,
                         **({} if local else dict(sslrootcert=certifi.where())),
                         autocommit=True, row_factory=dict_row) as db:
        if db.info.host != '127.0.0.1' and local:
            raise ValueError('Invalid loopback host')
        db.execute("SET statement_timeout='30s'")
        for name, pin in [('web',web_id),('worker',worker_id)]:
            schema = 'ddops_'+name
            role = schema+'_app'
            with db.transaction():
                db.execute('SELECT pg_advisory_xact_lock(748105)')
                if not db.execute("SELECT 1 FROM pg_roles WHERE rolname=%s AND NOT rolsuper "
                                  "AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolbypassrls",
                                  (role,)).fetchone():
                    raise ValueError('Dedicated application role required')
                existing = db.execute('SELECT 1 FROM pg_namespace WHERE nspname=%s',(schema,)).fetchone()
                if not existing:
                    db.execute(sql.SQL('CREATE SCHEMA {}').format(sql.Identifier(schema)))
                db.execute(sql.SQL('SET search_path TO {}').format(sql.Identifier(schema)))
                if existing:
                    if db.execute('SELECT version,pin FROM installation').fetchall()!=[dict(version=1,pin=pin)]:
                        raise ValueError('Wrong installation or migration version')
                else:
                    db.execute('CREATE TABLE installation(version integer PRIMARY KEY,pin text NOT NULL)')
                    db.execute('INSERT INTO installation VALUES(1,%s)',(pin,))
                    db.execute((ROOT/f'001_{name}.sql').read_text())
                    if name=='web':
                        db.execute('INSERT INTO bootstrap_store VALUES(%s)',(pin,))
                        db.execute((ROOT/'001_guards.sql').read_text())
                if name=='web':
                    for migration in ('0011_workspace_requests.sql','0012_personal_reports.sql'):
                        db.execute((ROOT.parent/'drizzle'/migration).read_text())
            if name=='worker':
                # The official saver has concurrent index migrations requiring autocommit.
                PostgresSaver(db).setup()
            with db.transaction():
                args = dict(s=sql.Identifier(schema),r=sql.Identifier(role))
                for query in ['REVOKE ALL ON SCHEMA {s} FROM PUBLIC',
                              'GRANT USAGE ON SCHEMA {s} TO {r}',
                              'GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA {s} TO {r}',
                              'GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA {s} TO {r}',
                              'REVOKE INSERT,UPDATE,DELETE ON installation FROM {r}']:
                    db.execute(sql.SQL(query).format(**args))
                if name=='web':
                    db.execute('REVOKE INSERT,UPDATE,DELETE ON bootstrap_store,admin_bootstrap,bootstrap_audit FROM ddops_web_app')
                else:
                    db.execute('REVOKE INSERT,UPDATE,DELETE ON checkpoint_migrations FROM ddops_worker_app')


if __name__=='__main__':
    try:
        initialize(os.environ['DDOPS_MIGRATION_URL'],os.environ['DDOPS_WEB_STORE_ID'],
                   os.environ['DDOPS_WORKER_STORE_ID'])
    except Exception:
        raise SystemExit('Migration refused. Check the target database, roles, TLS and installation pins.')
    print('Development schema version 1 installed.')
