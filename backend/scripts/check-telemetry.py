"""Receive real OTLP events over loopback and validate them with OpenTelemetry protos."""
import base64
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
from threading import Thread
from urllib.request import Request,build_opener,ProxyHandler
from urllib.error import HTTPError
from google.protobuf.json_format import ParseDict
from opentelemetry.proto.collector.logs.v1.logs_service_pb2 import ExportLogsServiceRequest
from opentelemetry.proto.collector.trace.v1.trace_service_pb2 import ExportTraceServiceRequest

received=[]
class Receiver(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass
    def do_POST(self):
        data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        def wire(obj):
            if isinstance(obj,list):
                return [wire(x) for x in obj]
            if not isinstance(obj,dict):
                return obj
            out={}
            for key,value in obj.items():
                if key in ('traceId','spanId','parentSpanId'):
                    assert len(value)==(32 if key=='traceId' else 16)
                    out[key]=base64.b64encode(bytes.fromhex(value)).decode()
                else:
                    out[key]=wire(value)
            return out
        message={'/v1/traces':ExportTraceServiceRequest,'/v1/logs':ExportLogsServiceRequest}[self.path]()
        received.append(ParseDict(wire(data),message))
        self.send_response(200)
        self.send_header('content-type','application/json')
        self.end_headers()
        self.wfile.write(b'{}')

def main():
    home=Path(__file__).resolve().parents[1]
    client=build_opener(ProxyHandler({}))
    with HTTPServer(('127.0.0.1',0),Receiver) as receiver,tempfile.TemporaryDirectory() as directory:
        thread=Thread(target=receiver.serve_forever,daemon=True)
        thread.start()
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        origin=f'http://127.0.0.1:{port}'
        env={k:v for k,v in os.environ.items() if k in ('PATH','SYSTEMROOT','HOME','TEMP','TMP')}
        env.update(DDOPS_STORE=".verify-"+os.urandom(8).hex(),PORT=str(port),DB_FILE=str(Path(directory)/'check.db'),ORIGIN=origin,
                   OTEL_EXPORTER_OTLP_ENDPOINT=f'http://127.0.0.1:{receiver.server_port}')
        # Run from a clean folder so no production .env is loaded.
        (Path(directory)/'drizzle').mkdir()
        for migration in (home/'drizzle').glob('*.sql'):
            (Path(directory)/'drizzle'/migration.name).write_bytes(migration.read_bytes())
        proc=subprocess.Popen(['node',str(home/'scripts/server.mjs')],cwd=directory,env=env,stdout=subprocess.PIPE,text=True)
        try:
            while 'listening' not in proc.stdout.readline():
                assert proc.poll() is None
            key=(Path(directory)/'data/sign-in.txt').read_text().strip().split('#login=')[-1]
            assert key
            headers={'Authorization':'Bearer '+key,'Content-Type':'application/json','X-DDOps':'console'}
            def request(endpoint,body=None):
                return client.open(Request(origin+'/api/ops/'+endpoint,headers=headers,data=body),timeout=10)
            view=json.load(request('overview'))
            assert not view['parcels'] and view['fedex']['last'] is None
            try:
                request('sync',b'{}')
            except HTTPError as e:
                assert e.code==503
            else:
                raise RuntimeError('Unexpected sync')
            metrics=request('metrics').read().decode()
            assert 'operation="poll",outcome="unavailable"' in metrics and 'operation="otlp",outcome="ok"' in metrics
            assert len(received)==3
            spans=[r.resource_spans[0].scope_spans[0].spans[0] for r in received[:2]]
            log=received[2].resource_logs[0].scope_logs[0].log_records[0]
            assert [s.name for s in spans]==['ddops.overview','ddops.poll']
            assert log.trace_id==spans[1].trace_id and log.span_id==spans[1].span_id
            assert all(s.end_time_unix_nano>=s.start_time_unix_nano for s in spans)
            assert key not in str(received)+metrics
            print('Verified authenticated HTTP, no shipment rows, HTTP 503, Prometheus counters, two OTLP spans and one correlated log.')
        finally:
            proc.terminate()
            proc.wait(timeout=8)
            receiver.shutdown()
            import shutil
            shutil.rmtree(home/'observer'/env['DDOPS_STORE'],ignore_errors=True)
if __name__=='__main__':
    main()
