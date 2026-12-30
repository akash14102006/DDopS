"""Create an isolated loopback cluster. Never read a deployment connection string."""
import os
import secrets
import shutil
import hashlib
import socket
import subprocess
import sqlite3
from contextlib import closing
import tempfile
from pathlib import Path

import psycopg
from migrate import initialize
from import_store import reconcile

BASE = Path(__file__).resolve().parents[1]


def import_check(url,pins):
    with tempfile.TemporaryDirectory() as tmp:
        directory=Path(tmp)
        web=directory/'web.db'
        with closing(sqlite3.connect(web)) as db:
            for migration in sorted((BASE/'drizzle').glob('*.sql')):
                db.executescript(migration.read_text(encoding='utf8'))
            db.execute('UPDATE bootstrap_store SET id=?',(pins[0],))
            db.execute("INSERT INTO admission_events VALUES('isolated',1)")
            db.commit()
        # Initialize the same tables as the isolated worker, with no operator data.
        env=dict(PATH=os.environ['PATH'],DDOPS_HOME=tmp,DDOPS_BRIDGE='1',FEDEX_ENABLED='false')
        if os.name=='nt':
            env['SystemRoot']=os.environ['SystemRoot']
        import sys
        subprocess.run([sys.executable,'-c','import server,llm_store;llm_store.migrate(server.base);'
                        'server.saver.setup();server.saver.conn.close()'],cwd=BASE/'agents',env=env,check=True)
        for name in ('runs.db','checkpoints.db','groq.db'):
            with closing(sqlite3.connect(directory/name)) as db:
                db.execute('CREATE TABLE ddops_store(id TEXT PRIMARY KEY,component TEXT)')
                db.execute('INSERT INTO ddops_store VALUES(?,?)',(pins[1],name))
                db.commit()
        with psycopg.connect(url,autocommit=True) as db:
            dry=reconcile(db,web,directory,*pins)
            assert dry['matched']<dry['source_rows']
            first=reconcile(db,web,directory,*pins,apply=True)
            assert first==dry
            repeat=reconcile(db,web,directory,*pins,apply=True)
            assert repeat['matched']==repeat['source_rows']
            with closing(sqlite3.connect(web)) as source:
                source.execute("UPDATE admission_events SET t=2")
                source.commit()
            try:
                reconcile(db,web,directory,*pins,apply=True)
                raise AssertionError('Conflicting source accepted')
            except ValueError as exc:
                assert 'Conflicting identity or record' in str(exc)
            assert db.execute('SELECT t FROM ddops_web.admission_events').fetchall()==[(1,)]
            print('Dry-run, import, idempotent replay and conflict rollback passed', flush=True)


def snapshot_state(url):
    """Compare every application table in this temporary, quiescent cluster."""
    result={}
    with psycopg.connect(url) as db:
        db.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY')
        tables=db.execute("SELECT schemaname,tablename FROM pg_tables "
                          "WHERE schemaname IN ('ddops_web','ddops_worker')").fetchall()
        for schema,table in tables:
            values=db.execute(psycopg.sql.SQL('SELECT to_jsonb(t)::text FROM {} AS t ORDER BY 1')
                              .format(psycopg.sql.Identifier(schema,table)))
            digest=hashlib.sha256()
            for row, in values:
                digest.update(row.encode()+b'\n')
            result[(schema,table)]=(values.rowcount,digest.digest())
    for table in [('ddops_web','accounts'),('ddops_web','bootstrap_audit'),
                  ('ddops_worker','runs'),('ddops_worker','checkpoints'),('ddops_worker','events')]:
        assert result[table][0]>0
    return result


def logical_restore(binaries, url, secret, port, before):
    """Round-trip a custom-format dump into an empty database in this test cluster."""
    suffix = '.exe' if os.name == 'nt' else ''
    dump, restore = (binaries/(name+suffix) for name in ('pg_dump','pg_restore'))
    if not (dump.is_file() and restore.is_file()):
        if os.environ.get('CI') or os.environ.get('DDOPS_REQUIRE_DUMP') == '1':
            raise RuntimeError('PostgreSQL client utilities required for restore checks')
        print('Logical restore skipped locally. Missing pg_dump or pg_restore.', flush=True)
        return
    # Do not inherit service definitions or pass a password to the process list.
    env = {k:os.environ[k] for k in ('PATH','SystemRoot','TEMP','TMP') if k in os.environ}
    env.update(PGHOST='127.0.0.1', PGPORT=str(port), PGUSER='operator', PGPASSWORD=secret)
    options = dict(check=True, env=env, timeout=90, stdout=subprocess.PIPE)
    archive = subprocess.run([dump,'-w','-Fc','-d','postgres'], **options).stdout
    with psycopg.connect(url, autocommit=True) as db:
        db.execute('CREATE DATABASE recovery_copy TEMPLATE template0')
    subprocess.run([restore,'-w','--exit-on-error','--single-transaction','-d','recovery_copy'],
                   input=archive, **options)
    copy = url.rsplit('/',1)[0]+'/recovery_copy'
    if snapshot_state(copy) != before:
        raise RuntimeError('Logical restore failed content verification')
    print('Logical restore into empty database matched',len(before),'tables',flush=True)


def check(url,restore):
    pins = [secrets.token_hex(16) for _ in range(2)]
    clients = {}
    with psycopg.connect(url) as db:
        print("Local PostgreSQL", db.info.server_version, flush=True)
        for name in ('web','worker'):
            role = 'ddops_'+name+'_app'
            password = secrets.token_hex(24)
            db.execute(psycopg.sql.SQL('CREATE ROLE {} LOGIN PASSWORD {}').format(
                psycopg.sql.Identifier(role), psycopg.sql.Literal(password)))
            clients[name] = 'postgresql://'+role+':'+password+'@'+url.split('@')[1]
    for _ in range(2):
        initialize(url,*pins,local=True)
    password=secrets.token_hex(24)
    with psycopg.connect(url,autocommit=True) as db:
        db.execute(psycopg.sql.SQL("CREATE ROLE ddops_web_bootstrap LOGIN PASSWORD {}").format(
            psycopg.sql.Literal(password)))
        db.execute((BASE/'postgres/operator.sql').read_text())
    operator='postgresql://ddops_web_bootstrap:'+password+'@'+url.split('@')[1]
    for name, other in [('worker','web'),('web','worker')]:
        with psycopg.connect(clients[name]) as db:
            assert not db.execute("SELECT has_schema_privilege(%s,'usage')",('ddops_'+other,)).fetchone()[0]
    print("Migration replay and role isolation passed", flush=True)
    import_check(url,pins)
    env={'PATH':os.environ['PATH'],'NODE_ENV':'test','DDOPS_WEB_POSTGRES':clients['web'],
         'DDOPS_WEB_STORE_ID':pins[0],'ISOLATED_OPERATOR_URL':operator}
    if os.name=='nt':
        env['SystemRoot']=os.environ['SystemRoot']
    subprocess.run(['node','postgres/check-web.mjs'],cwd=BASE,env=env,check=True,timeout=90)
    with tempfile.TemporaryDirectory() as worker:
        import sys
        env.pop('DDOPS_WEB_POSTGRES')
        env.pop('ISOLATED_OPERATOR_URL')
        env.update(DDOPS_STORAGE='postgres',DDOPS_PG_TEST='1',DDOPS_BRIDGE='1',
                   DDOPS_HOME=worker,DDOPS_WORKER_POSTGRES=clients['worker'],
                   DDOPS_WORKER_STORE_ID=pins[1],PYTHONPATH=os.environ.get('PYTHONPATH',''),
                   DDOPS_SERVICE='isolated',DDOPS_MODEL='',FEDEX_ENABLED='false')
        for phase in ('start','resume'):
            subprocess.run([sys.executable,'../postgres/check_worker.py',phase],cwd=BASE/'agents',
                           env=env,check=True,timeout=90)
            if phase=='start':
                restore()
        assert not list(Path(worker).glob('*.db'))
        print('Worker replacement and checkpoint resume passed',flush=True)


def main():
    binaries = Path(os.environ['DDOPS_PG_BIN']).resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix='ddops-pg-',ignore_cleanup_errors=True) as tmp:
        root = Path(tmp)
        dbdir = root/'data'
        secret = secrets.token_hex(24)
        with socket.socket() as s:
            s.bind(('127.0.0.1',0))
            port = s.getsockname()[1]
        def pg(command,*args,**kwargs):
            exe = binaries/(command + ('.exe' if os.name=='nt' else ''))
            return subprocess.run([exe,'-D',dbdir,*args],cwd=tmp,check=True,timeout=100,
                                  creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0),**kwargs)
        with tempfile.NamedTemporaryFile(dir=tmp,delete=False) as f:
            f.write((secret+'\n').encode())
        pg('initdb','--auth=scram-sha-256','--encoding=UTF8','--locale=C','-U','operator',
           '--pwfile='+f.name,stdout=subprocess.DEVNULL)
        Path(f.name).unlink()
        options = f'-p {port} -h 127.0.0.1 -c shared_buffers=12MB -c max_connections=24'
        if os.name != 'nt':
            options += ' -k '+tmp
        url=f'postgresql://operator:{secret}@127.0.0.1:{port}/postgres'
        def start():
            pg('pg_ctl','start','-l',root/'postgres.log','-w','-o',options)
        def stop():
            pg('pg_ctl','stop','-m','fast','-w')
        def restore():
            nonlocal dbdir
            before=snapshot_state(url)
            logical_restore(binaries,url,secret,port,before)
            stop()
            # Offline physical restore on the same PostgreSQL build. Never copy a running cluster.
            backup=shutil.copytree(dbdir,root/'frozen')
            dbdir=shutil.copytree(backup,root/'restored')
            start()
            assert before==snapshot_state(url)
            # Rehearse rollback before admitting any writes, then return to the restored copy.
            stop()
            dbdir=root/'data'
            start()
            assert before==snapshot_state(url)
            stop()
            dbdir=root/'restored'
            start()
            assert before==snapshot_state(url)
            print('Cold restore and pre-write rollback matched',len(before),'tables',flush=True)
        start()
        try:
            check(url,restore)
        finally:
            if (dbdir/'postmaster.pid').is_file():
                stop()


if __name__ == '__main__':
    main()
