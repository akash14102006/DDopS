"""Compare a frozen, pinned SQLite snapshot with development PostgreSQL. Dry-run by default."""
import argparse
import os
import sqlite3
import sys
from contextlib import ExitStack, closing
from pathlib import Path

import psycopg
import certifi
from psycopg import sql

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'agents'))
from worker_state import validate


def source(stack,path):
    db=stack.enter_context(closing(sqlite3.connect(path.resolve(strict=True).as_uri()+'?mode=ro',uri=True)))
    db.execute('BEGIN')
    if db.execute('PRAGMA quick_check').fetchall()!=[('ok',)] or db.execute('PRAGMA foreign_key_check').fetchone():
        raise ValueError('Invalid source')
    return db


def copy_table(pg,db,name,apply):
    if not name.isidentifier():
        raise ValueError('Invalid table')
    fields=pg.execute("""SELECT column_name,is_identity FROM information_schema.columns
        WHERE table_schema=current_schema() AND table_name=%s ORDER BY ordinal_position""",(name,)).fetchall()
    cols=[n for n,_ in fields]
    actual=[r[1] for r in db.execute(f'PRAGMA table_info("{name}")')]
    if not actual or set(actual)!=set(cols)-{'rowid'}:
        raise ValueError('Column mismatch')
    # Include the SQLite cursor for append-only tables without primary keys.
    keys=[r[1] for r in db.execute(f'PRAGMA table_info("{name}")') if r[5]] or ['rowid']
    if name in ('choices','admission_events'):
        keys=['rowid']
    if not set(keys)<=set(cols):
        raise ValueError('No stable import key')
    table=sql.Identifier(name)
    listing=sql.SQL(',').join(map(sql.Identifier,cols))
    where=sql.SQL(' AND ').join(sql.SQL('{}=%s').format(sql.Identifier(k)) for k in keys)
    lookup=sql.SQL('SELECT {} FROM {} WHERE {}').format(listing,table,where)
    insert=sql.SQL('INSERT INTO {} ({}) VALUES ({})').format(
        table,listing,sql.SQL(',').join(sql.Placeholder() for _ in cols))
    count=matched=0
    names=','.join('"'+n+'"' for n in cols)
    for row in db.execute(f'SELECT {names} FROM "{name}"'):
        count+=1
        prior=pg.execute(lookup,[row[cols.index(k)] for k in keys]).fetchone()
        if prior is not None:
            if tuple(prior)!=row:
                raise ValueError('Conflicting identity or record')
            matched+=1
        elif apply:
            pg.execute(insert,row)
    expected=count if apply else matched
    if pg.execute(sql.SQL('SELECT count(*) FROM {}').format(table)).fetchone()[0]!=expected:
        raise ValueError('Unexpected destination records')
    for col,identity in fields:
        if apply and identity=='YES' and count>matched:
            # ALTER ... RESTART is transactional, unlike setval.
            nxt=pg.execute(sql.SQL('SELECT max({})+1 FROM {}').format(sql.Identifier(col),table)).fetchone()[0]
            pg.execute(sql.SQL('ALTER TABLE {} ALTER COLUMN {} RESTART WITH {}').format(
                table,sql.Identifier(col),sql.Literal(nxt)))
    return count,matched


def reconcile(pg,web,worker,web_pin,worker_pin,apply=False):
    validate(worker,worker_pin)
    with ExitStack() as stack,pg.transaction():
        pg.execute("SET LOCAL lock_timeout='3s'")
        pg.execute("SELECT pg_advisory_xact_lock(748105)")
        site=source(stack,web)
        jobs=source(stack,worker/'runs.db')
        ledger=source(stack,worker/'groq.db')
        cp=source(stack,worker/'checkpoints.db')
        if site.execute('SELECT id FROM bootstrap_store').fetchall()!=[(web_pin,)]:
            raise ValueError('Wrong source')
        if jobs.execute("SELECT 1 FROM runs WHERE state IN ('queued','running','interrupted') LIMIT 1").fetchone():
            raise ValueError('Drain worker first')
        if site.execute("SELECT 1 FROM jobs WHERE state='running' LIMIT 1").fetchone():
            raise ValueError('Drain web jobs first')
        threads=cp.execute('SELECT count(DISTINCT thread_id) FROM checkpoints').fetchone()[0]
        writes=cp.execute('SELECT count(*) FROM writes').fetchone()[0]
        if apply and (threads or writes):
            raise ValueError('Checkpoint conversion requires review')
        result={'threads_preserved':threads,'pending_writes':writes,'source_rows':0,'matched':0}
        for schema,pin in [('ddops_web',web_pin),('ddops_worker',worker_pin)]:
            pg.execute(sql.SQL('SET LOCAL search_path TO {}').format(sql.Identifier(schema)))
            if pg.execute('SELECT version,pin FROM installation').fetchall()!=[(1,pin)]:
                raise ValueError('Wrong target')
            if schema=='ddops_web':
                tables=[r[0] for r in site.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name!='migrations' ORDER BY rowid")]
                target={r[0] for r in pg.execute("SELECT tablename FROM pg_tables WHERE schemaname='ddops_web' AND tablename!='installation'")}
                if set(tables)!=target:
                    raise ValueError('Web schema mismatch')
                tables.remove('admin_bootstrap')
                tables.insert(0,'admin_bootstrap')
                if site.execute("SELECT 1 FROM accounts a WHERE role='admin' AND NOT EXISTS (SELECT 1 FROM admin_bootstrap b WHERE b.scope=a.scope)").fetchone():
                    raise ValueError('Unsealed grant')
            else:
                tables=['runs','inbox','inputs','events','seen','requests']
            for name in tables:
                db=site if schema=='ddops_web' else ledger if name=='requests' else jobs
                if apply:
                    pg.execute(sql.SQL('LOCK TABLE {} IN ACCESS EXCLUSIVE MODE').format(sql.Identifier(name)))
                total,matched=copy_table(pg,db,name,apply)
                result['source_rows']+=total
                result['matched']+=matched
        return result


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('web',type=Path)
    parser.add_argument('worker',type=Path)
    parser.add_argument('--apply-offline-development',action='store_true')
    args=parser.parse_args()
    try:
        with psycopg.connect(os.environ['DDOPS_MIGRATION_URL'],sslmode='verify-full',sslrootcert=certifi.where(),connect_timeout=10) as conn:
            print(reconcile(conn,args.web,args.worker,os.environ['DDOPS_WEB_STORE_ID'],
                            os.environ['DDOPS_WORKER_STORE_ID'],args.apply_offline_development))
    except Exception:
        raise SystemExit('Import refused. Check pins, source schema, conflicting records and pending checkpoints.')
