"""Isolated quota and privacy tests. Never contact a provider or write to the application ledger."""
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
import groq_client as client


class QuotaTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(patch.object(client, "ROOT", Path(temp.name)))
        self.enterContext(patch.object(client, "CAP", dict(concurrency=10,run_tokens=200,rp5h=100,tp5h=1000,rpm=5, tpm=100, rpd=10, tpd=200)))
        self.enterContext(patch.object(client.time, "time", return_value=1700000100))
        client.ledger().close()

    def test_hierarchical_limits(self):
        with patch.dict("os.environ",DDOPS_USER_TPM="30",DDOPS_ORG_TPM="50"):
            def enter(key,user,org):
                return client.reserve(key,"trace",20,quota=dict(principal=user,organization=org))[0]
            self.assertIsNone(enter("first","a","east"))
            self.assertEqual(enter("second","a","east"),"user_minute_limit")
            self.assertIsNone(enter("third","b","east"))
            self.assertEqual(enter("fourth","c","east"),"org_minute_limit")
            self.assertIsNone(enter("fifth","c","west"))

    def test_concurrent_reservations(self):
        with ThreadPoolExecutor(max_workers=6) as pool:
            states = list(pool.map(lambda i: client.reserve(str(i),"trace",20)[0], range(10)))
        self.assertEqual(states.count(None),5)
        self.assertEqual(states.count("minute_limit"),5)
        self.assertEqual(client.usage()["rpm"],5)
        self.assertEqual(client.usage()["tpm"],0)  # unmetered, never show guesses

    def test_day_minute_and_cooldown(self):
        self.assertEqual(client.reserve("a","log",95)[0],None)
        self.assertEqual(client.reserve("b","log",6)[0],"minute_limit")
        client.time.time.return_value += 61
        self.assertEqual(client.reserve("c","log",100)[0],None)
        client.time.time.return_value += 61
        self.assertEqual(client.reserve("d","log",8)[0],"daily_limit")
        conn=client.ledger()
        with conn:
            conn.execute("update requests set retry=?",(client.time.time()+30,))
        conn.close()
        self.assertEqual(client.reserve("d","log",1),("provider_rate_limited",30))
        client.time.time.return_value += 86400
        self.assertEqual(client.reserve("e","log",100)[0],None)

    def test_daily_request_cap_and_billing(self):
        client.CAP['rpd']=1
        self.assertEqual(client.reserve("a","api",40)[0],None)
        self.assertEqual(client.reserve("b","api",40)[0],"daily_limit")
        self.assertAlmostEqual(client.bill(1000000,1000000,500000),0.49)

    def test_private_content_blocked_before_provider(self):
        with patch.object(client,'ready',return_value=True):
            result=client.infer('log',None,'',dict(observations=[dict(ref='evidence1')],question='password'))
            self.assertEqual(result['status'],'private_input_blocked')
            self.assertEqual(client.usage()['rpm'],0)


    def test_gateway_guards(self):
        client.CAP.update(concurrency=1,run_tokens=70,itpm=60,otpm=20)
        self.assertEqual(client.reserve('0','api',85,'r0',output_cap=21)[0],'minute_limit')
        self.assertEqual(client.reserve('1','api',51,'r1',output_cap=10)[0],None)
        self.assertEqual(client.reserve('2','api',1,'r1')[0],'duplicate_prevented')
        self.assertEqual(client.reserve('2','api',1,'r2')[0],'concurrency_limit')
        client.CAP['concurrency']=2
        self.assertEqual(client.reserve('2','judge',20,'r1',output_cap=5)[0],'investigation_limit')
        self.assertEqual(client.reserve('2','api',25,'r2')[0],'minute_limit')
        self.assertEqual(client.reserve('2','api',16,'r2',output_cap=14)[0],'minute_limit')
        for key in ('daily','monthly'):
            with patch.dict(client.store.BUDGET,{key:0}):
                self.assertEqual(client.reserve("2","api",3,'r2')[0],key+'_budget')
        self.assertEqual(client.retry_delay('2.2'),3)

    def test_missing_key_and_private_data(self):
        with patch.object(client,'ready',return_value=False):
            self.assertEqual(client.infer('api',None,'',{})['status'],'credential_unavailable')
        self.assertIn('withheld',client.scrub('bearer credential'))
        self.assertEqual(client.usage()['rpm'],0)


    def test_five_hour_request_window_crosses_midnight(self):
        client.CAP.update(rp5h=2,tp5h=150)
        midnight=1700006400
        client.time.time.return_value=midnight-90
        self.assertEqual(client.reserve("a","trace",25)[0],None)
        client.time.time.return_value=midnight-30
        self.assertEqual(client.reserve("b","log",25)[0],None)
        client.time.time.return_value=midnight+30
        self.assertEqual(client.reserve("c","log",25),("five_hour_limit",17880))
        windows=client.usage()['windows']
        self.assertEqual(windows['daily']['requests'],0)
        self.assertEqual(windows['five_hour']['requests'],2)
        self.assertEqual(windows['five_hour']['remaining_tokens'],100)
        client.time.time.return_value=midnight-90+18000
        self.assertEqual(client.reserve("c","log",25)[0],None)

    def test_release_enough_capacity_and_reconcile(self):
        client.CAP.update(tp5h=100)
        for k in ("a","b","c"):
            self.assertEqual(client.reserve(k,"log",30)[0],None)
            client.time.time.return_value+=100
        self.assertEqual(client.reserve("d","log",50),("five_hour_limit",17800))
        with client.ledger() as c:
            c.execute("update requests set prompt=5,completion=4,status='responded' where id in ('a','b')")
        c.close()
        q=client.usage()['windows']['five_hour']
        self.assertEqual((q['tokens'],q['held'],q['remaining_tokens']),(18,30,52))
        self.assertEqual(client.reserve("d","log",50)[0],None)

    def test_parallel_five_hour_cap(self):
        client.CAP.update(rp5h=2)
        with ThreadPoolExecutor(max_workers=6) as pool:
            states=list(pool.map(lambda i:client.reserve(str(i),"trace",10)[0],range(8)))
        self.assertEqual(states.count(None),2)
        self.assertEqual(states.count('five_hour_limit'),6)
        self.assertEqual(client.usage()['windows']['daily']['requests'],2)


class HostedReceipts(unittest.TestCase):
    def test_correlation_without_disclosing_requests(self):
        import json
        run = "c" * 32
        with patch.dict("os.environ", X_ZOHO_CATALYST_LISTEN_PORT="9000"), patch("builtins.print") as log:
            client.record_hosted(run, result={"status":"responded","data":"private",
                "receipt":{"http":200,"input_tokens":120,"output_tokens":15,"elapsed_ms":214,
                           "provider_id":"private","request_id":"private"}})
            client.record_hosted(run, workflow="awaiting_review")
            provider, workflow = [json.loads(c.args[0]) for c in log.call_args_list]
            self.assertEqual(provider["run_tag"],workflow["run_tag"])
            self.assertEqual(workflow["state"],"awaiting_review")
            self.assertEqual(provider["output_tokens"],15)
            self.assertNotIn("private",str(log.call_args_list))
            self.assertNotIn(run,str(log.call_args_list))

    def test_no_local_output_or_untrusted_fields(self):
        with patch.dict("os.environ", X_ZOHO_CATALYST_LISTEN_PORT=""), patch("builtins.print") as log:
            client.record_hosted(None, workflow="complete")
            log.assert_not_called()
        with patch.dict("os.environ", X_ZOHO_CATALYST_LISTEN_PORT="9000"), patch("builtins.print") as log:
            client.record_hosted("private",result={"status":"private","receipt":{"http":"private"}})
            self.assertNotIn("private",str(log.call_args_list))
            log.side_effect=BrokenPipeError()
            client.record_hosted(None,workflow="failed")
