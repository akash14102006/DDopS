"""No operator database, network listener, model or actual shipment is used."""
import os, tempfile, uuid, time, unittest, json
from datetime import timedelta
from pathlib import Path
from fastapi.testclient import TestClient
tmp=tempfile.TemporaryDirectory()
os.environ.update(DDOPS_HOME=tmp.name,DDOPS_BRIDGE='1',DDOPS_PARENT_WATCH='0',DDOPS_MODEL='',DDOPS_DISPATCH_SOURCE='isolated')
from evidence import now, stamp, select, problems, Event, summarize
import server
from graph import report,correlate

def item(kind,**kwargs):
    t=kwargs.pop('at',now())
    return dict(service='isolated',signal=kind,id=uuid.uuid4().hex,observed_at=t.isoformat(),**kwargs)

class Gates(unittest.TestCase):
    def test_hosted_worker_requires_positive_grant(self):
        from unittest.mock import patch
        import httpx
        with patch.dict(os.environ, X_ZOHO_CATALYST_LISTEN_PORT="8080"), patch("httpx.post") as post:
            run = uuid.uuid4().hex
            post.return_value = httpx.Response(403, json={"allowed": True})
            self.assertFalse(server.authorized_run(run))
            post.return_value = httpx.Response(200, json={"allowed": True})
            self.assertTrue(server.authorized_run(run))
            self.assertEqual(post.call_args.kwargs["headers"]["X-DDops-Run"], run)
            post.side_effect = httpx.ConnectTimeout("No service")
            self.assertFalse(server.authorized_run(run))

    def test_app_sail_chunked_posts(self):
        from unittest.mock import patch
        headers = {"Authorization": "Bearer " + server.token, "Content-Type": "application/json"}
        with patch.dict(os.environ, X_ZOHO_CATALYST_LISTEN_PORT="8080"):
            with TestClient(server.app, headers=headers) as client:
                # Missing fields reach schema validation. Oversized streams stop before parsing.
                valid_size = client.post("/host", content=iter([b"{", b"}"]))
                self.assertEqual(valid_size.status_code, 422)
                too_large = client.post("/host", content=iter([b" " * 65536, b" "]))
                self.assertEqual(too_large.status_code, 413)
                denied = client.post("/host", headers={"Origin": "https://example.org"}, content=b"{}")
                self.assertEqual(denied.status_code, 401)

    def test_scan_display_comparison(self):
        scan=Event(**item('delivery',stage='delivered',customer_stage='in_transit',parcel_hash='a'*64)).row()
        self.assertEqual([kind for kind,_ in problems([scan],stamp())],['display_mismatch'])
        fixed=dict(scan,customer_stage='delivered',observed_at=(now()+timedelta(seconds=1)).isoformat())
        self.assertEqual(list(problems([fixed,scan],(now()+timedelta(seconds=2)).isoformat())),[])
        self.assertEqual(list(problems([dict(scan,customer_stage=None)],stamp())),[])

    def test_restart(self):
        headers={'Authorization':'Bearer '+server.token}
        run=uuid.uuid4().hex
        current=now()
        trace=uuid.uuid4().hex
        row=item('trace',trace_id=trace,span_id=trace[:16],status=503,ms=5)
        with TestClient(server.app,headers=headers) as c:
            self.assertEqual(c.get('/health',headers={'Origin':'http://localhost'}).status_code,401)
            self.assertEqual(c.get('/health',headers={'Authorization':'Bearer invalid'}).status_code,401)
            payload=dict(id=run,kind='auto',question='Inspect the isolated failure',records=[row],sources={},as_of=stamp())
            for _ in range(2):self.assertEqual(c.post('/host',json=payload).status_code,202)
            self.assertEqual(len(c.get('/runs').json()),1)
            result=c.get('/runs/'+run+'/stream')
            self.assertIn('awaiting_review',result.text)
            output=c.get('/runs/'+run).json()['output']
            self.assertEqual(output['ai']['status'],'no_model_configured')
            self.assertIsNone(output['report']['recommendation'])
            hist=c.get('/runs/'+run+'/history').json()
            events=c.get('/runs/'+run+'/stream',headers={'Last-Event-ID':str(hist[-2]['seq'])})
            self.assertEqual(events.text.count('data: '),1)
            parcel='c'*64
            older=item('delivery',at=current-timedelta(hours=3),due=(current-timedelta(hours=2)).isoformat(),stage='accepted',parcel_hash=parcel)
            newer=item('delivery',stage='delivered',parcel_hash=parcel,lat=12,lon=18)
            self.assertEqual(c.post('/events',json=[newer,older]).json()['inserted'],2)
            self.assertEqual(c.post('/events',json=[older]).json()['inserted'],0)
            self.assertEqual(c.post('/events',json=[dict(older,stage='exception')]).status_code,409)
            self.assertEqual(c.post('/events',json=[dict(older,service='unapproved')]).status_code,403)
            rows,found=select(c.get('/journeys').json(),stamp(),parcel=parcel)
            self.assertEqual([x['stage'] for x in rows],['accepted','delivered'])
            self.assertFalse(found)
            self.assertTrue(list(problems(rows[:1],stamp())))
        # Reopen the checkpoint store in a fresh application lifespan.
        from langgraph.checkpoint.sqlite import SqliteSaver
        import sqlite3
        server.saver.conn.close()
        from worker_state import acquire, snapshot
        from llm_store import migrate
        original = server.base
        migrate(original)
        restored = Path(self.enterContext(tempfile.TemporaryDirectory())) / "private"
        identity = snapshot(original, restored)
        # A second snapshot must never bless a ledger copied from a different installation.
        from contextlib import closing
        duplicate = restored.parent / "second"
        second_id = snapshot(restored, duplicate)
        self.assertNotEqual(identity, second_id)
        with closing(sqlite3.connect(duplicate / "groq.db")) as db:
            with db:
                db.execute("UPDATE ddops_store SET id=?", (identity,))
        refused = restored.parent / "mixed"
        with self.assertRaises(ValueError):
            snapshot(duplicate, refused)
        self.assertFalse(refused.exists())
        env = {"DDOPS_HOME": str(restored), "DDOPS_WORKER_STORE_ID": identity}
        app = Path(__file__).resolve().parent
        with self.assertRaises(ValueError):
            acquire({}, app)
        with self.assertRaises(ValueError):
            acquire(env, restored.parent)
        with self.assertRaises(ValueError):
            acquire(dict(env, DDOPS_WORKER_STORE_ID=uuid.uuid4().hex), app)
        with self.assertRaises(FileExistsError):
            snapshot(original, restored)
        server.base, lock = acquire(env, app)
        self.addCleanup(setattr, server, "base", original)
        self.addCleanup(lock.close)
        with self.assertRaises(sqlite3.OperationalError):
            acquire(env, app)
        server.saver=SqliteSaver(sqlite3.connect(server.base/'checkpoints.db',check_same_thread=False))
        server.graph=server.build(server.saver,server.emit)
        with TestClient(server.app,headers=headers) as c:
            decision=dict(reviewer='reviewer',choice='reject',reason='Isolated test')
            path='/runs/'+run
            self.assertEqual(c.get(path).json()['state'],'awaiting_review')
            self.assertEqual(c.get(path+'/history').json(),hist)
            self.assertEqual(c.post('/host',json=payload).status_code,202)
            self.assertEqual(len(c.get('/runs').json()),1)
            self.assertEqual(c.post(path+'/review',json=decision).status_code,202)
            self.assertEqual(c.post(path+'/review',json=decision).status_code,409)
            c.get(path+'/stream')
            self.assertFalse(c.get(path).json()['output']['review']['executed'])
        server.saver.conn.close()
        lock.close()
        with sqlite3.connect(original/'runs.db') as db:
            self.assertEqual(db.execute("SELECT state FROM runs WHERE id=?", (run,)).fetchone()[0], 'awaiting_review')
        db.close()
        (restored/'checkpoints.db').unlink()
        with self.assertRaises(ValueError):
            acquire(env, app)
        self.assertFalse((restored/'checkpoints.db').exists())

    def test_packet(self):
        tr=uuid.uuid4().hex
        logs=[Event(**item('log',level='INFO',event='read',group='storage')).row() for _ in range(50)]
        parent=Event(**item('trace',span_id='b'*16,trace_id=tr,status=200,ms=10)).row()
        child=Event(**item('trace',span_id='a'*16,parent='b'*16,trace_id=tr,status=500,ms=5.283)).row()
        sql=Event(**item('sql',trace_id=tr,sql_code='SQLITE_ERROR',fingerprint='f'*16)).row()
        rows=[parent,child,sql]+logs
        findings=[dict(x,kind=k) for k,x in problems(rows,stamp())]
        packet=correlate(dict(findings=findings,evidence=rows))['packet']
        self.assertEqual(next(x['occurrences'] for x in packet if x['signal']=='log'),50)
        self.assertEqual(next(x['ms'] for x in packet if x['ref']==child['ref']),5.283)
        self.assertTrue(any(x.get('detected')=='database_error' for x in packet))
        self.assertEqual(summarize('trace',rows)['call_edges'],[{'from':parent['ref'],'to':child['ref']}])
        self.assertLessEqual(len(json.dumps(packet)),3200)
        self.assertLessEqual(len(packet),10)
        state=dict(evidence=rows,packet=packet,sections={},sources={},findings=findings,
                   ai={'status':'responded','data':dict(hypothesis='HTTP 500',alternative='Unknown',next_read='Check response',refs=[child['ref']])},
                   judge={'status':'responded','data':dict(vote='supported',refs=[child['ref'],'outside'])})
        self.assertTrue(report(state)['report']['unsupported'])
        state['judge']={'status':'unavailable'}
        self.assertIsNone(report(state)['report']['recommendation'])
    def test_delivery_context(self):
        event=Event(**item('delivery',stage='exception',parcel_hash='a'*64,lat=42,lon=42)).row()
        packet=correlate(dict(evidence=[event],findings=[dict(event,kind='reported_exception')],sources={'delivery_query':True}))['packet']
        self.assertEqual(packet[0]['service'],'isolated')
        self.assertFalse(set(packet[0]).intersection(['lat','lon','parcel_hash']))
    def test_queue(self):
        q=server.RunQueue()
        with server.db() as c:
            for k in ['auto','manual']:
                c.execute("INSERT INTO runs VALUES(?,?,'complete',?,NULL)",(k,stamp(),k))
        for _ in range(31):q.put_nowait(('auto',{}))
        q.put_nowait(('manual',{}))
        self.assertTrue(q.full())
        self.assertEqual(q.get_nowait()[2][0],'manual')
        with server.db() as c:c.execute("DELETE FROM runs WHERE id IN ('manual','auto')")
    def test_detector(self):
        series=[Event(**item('trace',trace_id=uuid.uuid4().hex,span_id='a'*16,ms=5)).row() for _ in range(12)]
        self.assertFalse(list(problems(series,stamp())))
        series.append(Event(**item('trace',trace_id=uuid.uuid4().hex,span_id='b'*16,ms=900)).row())
        self.assertEqual(list(problems(series,stamp()))[0][0],'slow_span')
        hb=Event(**item('heartbeat',at=now()-timedelta(hours=2),due=(now()-timedelta(hours=1)).isoformat())).row()
        self.assertEqual(list(problems([hb],stamp()))[0][0],'heartbeat_overdue')
        self.assertFalse(list(problems([hb,Event(**item('heartbeat',due=(now()+timedelta(hours=1)).isoformat())).row()],stamp())))
        counters=[Event(**item('metric',run='a',metric='volume',total=n,result='all')).row() for n in [10,12,1]]
        self.assertIsNone(summarize('metric',counters)['counters'][0]['change'])
        s=dict(ai={'status':'responded','data':{'hypothesis':'Carrier failure','alternative':'Unknown','refs':['a'],'next_read':'Check logs'}},judge={'status':'responded','data':{'vote':'supported','refs':['b']}},findings=[],evidence=[],sources={},sections={},packet=[])
        self.assertIsNone(report(s)['report']['recommendation'])
def tearDownModule():
    server.saver.conn.close()
    tmp.cleanup()


class ExecutionGrantTest(unittest.TestCase):
    def test_revoked_and_expired_grants_fail_closed(self):
        import sqlite3
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'accounts.db'
            c=sqlite3.connect(path)
            try:
                c.executescript("""
                create table ai_runs(id,actor);
                create table account_sessions(digest,actor,expires,revision);
                create table accounts(id,revision,role,state,scope);
                create table run_access(run,session,deadline);
                insert into ai_runs values('job','u-person');
                insert into account_sessions values('key','u-person',9999999999999,1);
                insert into accounts values('u-person',1,'jury','active','local');
                insert into run_access values('job','key',9999999999999);
                """)
                with patch.dict(os.environ,DDOPS_AUTH_DB=str(path)):
                    self.assertFalse(server.authorized_run('job'))
                    c.execute("update accounts set role='reviewer'")
                    c.commit()
                    self.assertTrue(server.authorized_run('job'))
                    self.assertFalse(server.authorized_run('missing'))
                    for query in ["update accounts set scope='other'","update accounts set state='closing'",
                                  "update accounts set revision=2","update run_access set deadline=0",
                                  "delete from account_sessions"]:
                        c.execute(query)
                        c.commit()
                        self.assertFalse(server.authorized_run('job'))
                        if query.startswith("delete"):break
                        c.executescript("update accounts set scope='local',state='active',revision=1;update run_access set deadline=9999999999999;")
            finally:c.close()


if __name__=='__main__':
    unittest.main()

