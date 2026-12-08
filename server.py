#!/usr/bin/env python3
import argparse, json, os, re, secrets, subprocess, sys, tempfile, time, threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from studio_core import LIVE, parse_yaml, preview, validate_advanced, validate_config
from studio_v5 import audit, candidates, regex_lab, render_roundtrip, simulate, verify_fixture, version
ROOT=Path(__file__).resolve().parent
RUNTIME=Path(os.environ.get('STUDIO_RUNTIME',str(ROOT/'.studio-runtime'))).resolve()
TOKEN=secrets.token_urlsafe(32)
LIMIT=2_000_000
SLOTS=threading.BoundedSemaphore(4)
PUBLISH_LOCK=threading.Lock()
ASSETS = {
    '/studio.css': ('studio.css', 'text/css; charset=utf-8'),
    '/studio.js': ('studio.js', 'text/javascript; charset=utf-8'),
    '/workbench.js': ('workbench.js', 'text/javascript; charset=utf-8'),
}

def atomic_json(path,obj):
    path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    fd,tmp=tempfile.mkstemp(dir=path.parent,prefix='.tmp-')
    try:
        with os.fdopen(fd,'w',encoding='utf-8') as f: json.dump(obj,f,ensure_ascii=False); f.flush(); os.fsync(f.fileno())
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)

def check_rules(config, advanced):
    result = validate_config(config)
    if not isinstance(advanced, list):
        result['errors'].append('Advanced rules must be a list')
    else:
        for i, rule in enumerate(advanced, 1):
            try: validate_advanced(rule)
            except (TypeError, ValueError, KeyError, re.error, RecursionError) as error:
                result['errors'].append(f'Addon rule {i}: {error}')
    return result


def worker(data):
    op=data['op']
    if op=='parse':
        cfg=parse_yaml(data['yaml']); return {'config':cfg,**validate_config(cfg)}
    if op=='render':
        cfg=data['config']; rendered,notes=render_roundtrip(cfg,data.get('source','')); result=validate_config(cfg); result['notes']+=notes; return {'yaml':rendered,**result}
    if op=='regex_lab': return regex_lab(data)
    if op=='candidates': return candidates(data)
    if op=='simulate': return simulate(data)
    if op=='verify_fixture':
        result = verify_fixture(data)
        return {k: result[k] for k in ('outcome', 'detail', 'actual') if k in result}
    if op=='audit': return {'warnings':audit(data['config']),**validate_config(data['config'])}
    if op=='version': return {'mitmproxy':version(),'python':sys.version.split()[0]}
    if op=='preview': return preview(data)
    if op=='check': return check_rules(data['config'], data.get('advanced', []))
    raise ValueError('Unknown action')

def isolated(data):
    if not SLOTS.acquire(timeout=1): raise ValueError('Too many concurrent tests; try again.')
    try:
        p=subprocess.run([sys.executable,str(ROOT/'server.py'),'--worker'],input=json.dumps(data).encode('ascii'),capture_output=True,timeout=4)
        if p.returncode: raise ValueError('Validation worker failed')
        result=json.loads(p.stdout)
        if 'error' in result: raise ValueError(result['error'])
        return result
    except subprocess.TimeoutExpired: raise ValueError('Test exceeded 4 seconds (possible expensive regex or YAML).')
    finally: SLOTS.release()

class Handler(BaseHTTPRequestHandler):
    def content(self, body, mime, status=200):
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        try: self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError): pass

    def reply(self,obj,status=200):
        self.content(json.dumps(obj).encode('ascii'), 'application/json; charset=utf-8', status)
    def host_ok(self): return self.headers.get('Host') in (f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}')
    def do_GET(self):
        if not self.host_ok(): self.reply({'error':'Invalid Host'},403); return
        if self.path=='/':
            html = (ROOT/'index.html').read_text(encoding='utf-8').replace('__STUDIO_TOKEN__',TOKEN)
            self.content(html.encode(), 'text/html; charset=utf-8'); return
        if self.path in ASSETS:
            filename, mime = ASSETS[self.path]
            self.content((ROOT / filename).read_bytes(), mime); return
        if self.path=='/api/history':
            entries=[]
            for path in sorted((RUNTIME/'revisions').glob('*.json'),key=lambda p:p.stat().st_mtime,reverse=True)[:50]:
                try:
                    d=json.loads(path.read_text(encoding='utf-8')); entries.append({'revision':d['revision'],'created':d.get('created'),'options':list(d['config']),'advanced':len(d.get('advanced',[]))})
                except (OSError,ValueError,KeyError): pass
            self.reply({'entries':entries}); return
        if self.path=='/api/status':
            try: status=json.loads((RUNTIME/'status.json').read_text(encoding='utf-8'))
            except (OSError,ValueError): status={}
            try: rev=json.loads((RUNTIME/'desired.json').read_text(encoding='utf-8')).get('revision')
            except (OSError,ValueError): rev=None
            status['rollback_available']=bool(status.pop('rollback',None)); self.reply({'status':status,'revision':rev,'connected':time.time()-status.get('heartbeat',0)<5}); return
        self.reply({'error':'Not found'},404)
    def do_POST(self):
        if self.path!='/api' or not self.host_ok() or not secrets.compare_digest(self.headers.get('X-Studio-Token',''),TOKEN): self.reply({'error':'Forbidden'},403); return
        try:
            n=int(self.headers.get('Content-Length',0));
            if not 0<n<=LIMIT: raise ValueError('Request too large or empty')
            data=json.loads(self.rfile.read(n))
            if not isinstance(data, dict): raise ValueError('Expected a JSON object')
            if data.get('op') in ('publish','rollback'):
                try: status=json.loads((RUNTIME/'status.json').read_text(encoding='utf-8'))
                except FileNotFoundError: raise ValueError('No fresh proxy bridge heartbeat') from None
                if time.time()-status.get('heartbeat',0)>=5: raise ValueError('No fresh proxy bridge heartbeat')
                try: current=json.loads((RUNTIME/'desired.json').read_text(encoding='utf-8'))['revision']
                except FileNotFoundError: current=None
                if data.get('expected')!=current: raise ValueError('Revision changed; refresh status')
                if current is not None and status.get('revision')!=current: raise ValueError('A deployment is pending; wait for its acknowledgment')
                if data['op']=='rollback':
                    if current is None: raise ValueError('No published revision to roll back')
                    desired=json.loads((RUNTIME/'desired.json').read_text(encoding='utf-8'))
                    if time.time()-status.get('heartbeat',0)>=5 or status.get('applied')!=desired['revision'] or status.get('revision')!=desired['revision'] or status.get('error'): raise ValueError('Rollback requires a connected bridge and an acknowledged current revision')
                    baseline=status.get('rollback');
                    if not baseline: raise ValueError('No rollback baseline available')
                    if data.get('expected')!=status['applied']: raise ValueError('Revision changed; refresh status')
                    cfg=baseline['config']; adv=baseline['advanced']
                else:
                    cfg={k:v for k,v in data['config'].items() if k in LIVE}; adv=data.get('advanced',[])
                result=isolated({'op':'check','config':cfg,'advanced':adv})
                if result['errors']: self.reply(result,422); return
                rev=secrets.token_hex(8); entry=dict(revision=rev,config=cfg,advanced=adv,created=time.time());
                with PUBLISH_LOCK:
                    try: latest=json.loads((RUNTIME/'desired.json').read_text(encoding='utf-8'))['revision']
                    except FileNotFoundError: latest=None
                    if latest!=current: raise ValueError('Revision changed; refresh status')
                    fresh=json.loads((RUNTIME/'status.json').read_text(encoding='utf-8'))
                    if time.time()-fresh.get('heartbeat',0)>=5 or fresh.get('instance')!=status.get('instance'): raise ValueError('Proxy bridge changed; refresh status')
                    atomic_json(RUNTIME/'revisions'/f'{rev}.json',entry); atomic_json(RUNTIME/'desired.json',entry)
                self.reply(dict(revision=rev,**result)); return
            self.reply(isolated(data))
        except Exception as e: self.reply({'error':str(e)},400)
    def log_message(self,fmt,*args): pass

if __name__=='__main__':
    if '--worker' in sys.argv:
        try:
            import resource
            resource.setrlimit(resource.RLIMIT_AS,(768*1024*1024,768*1024*1024))
        except (ImportError,ValueError,OSError): pass
        try: print(json.dumps(worker(json.load(sys.stdin.buffer))))
        except Exception as e: print(json.dumps({'error':str(e)}))
    else:
        p=argparse.ArgumentParser(description='Local mitmproxy Studio'); p.add_argument('--port',type=int,default=8765); p.add_argument('--bind',choices=['127.0.0.1','0.0.0.0'],default='127.0.0.1',help='0.0.0.0 only for isolated containers with loopback-published ports'); a=p.parse_args(); server=ThreadingHTTPServer((a.bind,a.port),Handler); print(f'Studio: http://127.0.0.1:{server.server_port} (Ctrl+C to stop)',flush=True)
        try: server.serve_forever()
        except KeyboardInterrupt: pass
        finally: server.server_close()
