"""Optional real integration test; local HTTP fixture only, no external traffic."""
import http.client, importlib.util, json, os, re, socket, subprocess, sys, tempfile, threading, time, unittest, urllib.request
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
ROOT=Path(__file__).resolve().parent

def port():
    with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]

def wait_for(fn,seconds=25):
    end=time.monotonic()+seconds; last=None
    while time.monotonic()<end:
        try:
            result=fn()
            if result:return result
        except (OSError,ValueError) as e:last=e
        time.sleep(.2)
    raise AssertionError('Condition not reached: '+str(last))

class Origin(BaseHTTPRequestHandler):
    def do_GET(self):
        body=b'{"temperature":20}';self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def log_message(self,*a):pass

@unittest.skipUnless(importlib.util.find_spec('mitmproxy'),'install requirements-proxy.txt for real integration')
class LiveTest(unittest.TestCase):
    def test_publish_and_rollback(self):
        mitm=Path(sys.executable).parent/('mitmdump.exe' if os.name=='nt' else 'mitmdump')
        if not mitm.exists():self.skipTest('mitmdump executable unavailable in Python environment')
        origin=ThreadingHTTPServer(('127.0.0.1',0),Origin);thread=threading.Thread(target=origin.serve_forever,daemon=True);thread.start(); studioport=port();proxyport=port();base=f'http://127.0.0.1:{studioport}';processes=[]
        with tempfile.TemporaryDirectory() as tmp:
            env={**os.environ,'STUDIO_RUNTIME':str(Path(tmp)/'runtime')};logs=open(Path(tmp)/'test.log','w+b')
            try:
                for args in [[sys.executable,str(ROOT/'server.py'),'--port',str(studioport)],[str(mitm),'-q','--listen-host','127.0.0.1','--listen-port',str(proxyport),'--set','confdir='+str(Path(tmp)/'proxy'),'-s',str(ROOT/'studio_addon.py')]]:
                    processes.append(subprocess.Popen(args,env=env,stdout=logs,stderr=logs))
                def get(path):
                    with urllib.request.urlopen(base+path,timeout=2) as r:return r.read()
                html=wait_for(lambda:get('/')).decode();token=re.search(r'<meta name="studio-token" content="([^"]+)"',html)[1]
                def status():return json.loads(get('/api/status'))
                wait_for(lambda:status()['connected'])
                def through_proxy():
                    conn=http.client.HTTPConnection('127.0.0.1',proxyport,timeout=5)
                    try:
                        conn.request('GET',f'http://127.0.0.1:{origin.server_port}/');r=conn.getresponse();self.assertEqual(r.status,200);return json.loads(r.read())
                    finally:conn.close()
                self.assertEqual(wait_for(through_proxy),{'temperature':20})
                def post(payload):
                    req=urllib.request.Request(base+'/api',data=json.dumps(payload).encode(),headers={'Content-Type':'application/json','X-Studio-Token':token})
                    with urllib.request.urlopen(req,timeout=10) as r:return json.load(r)
                rev=post({'op':'publish','expected':None,'config':{'modify_body':['|~s & ~d ^127\\.0\\.0\\.1$|"temperature":20|"temperature":25']},'advanced':[]})['revision']
                wait_for(lambda:status()['status'].get('applied')==rev);self.assertEqual(through_proxy(),{'temperature':25})
                back=post({'op':'rollback','expected':rev})['revision'];wait_for(lambda:status()['status'].get('applied')==back);self.assertEqual(through_proxy(),{'temperature':20})
                self.assertEqual(len(json.loads(get('/api/history'))['entries']),2)
            except Exception:
                logs.flush();logs.seek(0);print(logs.read().decode(errors='replace'));raise
            finally:
                for p in processes:p.terminate()
                for p in processes:
                    try:p.wait(timeout=5)
                    except subprocess.TimeoutExpired:p.kill();p.wait()
                logs.close();origin.shutdown();origin.server_close()
if __name__=='__main__':unittest.main()
