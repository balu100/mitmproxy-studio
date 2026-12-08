"""Optional upstream mitmproxy addon: apply explicit local Studio snapshots."""
import asyncio, json, logging, os, sys, tempfile, time, copy, secrets
from pathlib import Path
from mitmproxy import ctx, flowfilter
ROOT=Path(__file__).resolve().parent
if str(ROOT) not in sys.path: sys.path.insert(0,str(ROOT))
from studio_core import LIVE, validate_config, validate_advanced, apply_advanced
RUNTIME=Path(os.environ.get('STUDIO_RUNTIME',str(ROOT/'.studio-runtime'))).resolve()
log=logging.getLogger(__name__)

def atomic(path,obj):
    path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    fd,tmp=tempfile.mkstemp(dir=path.parent,prefix='.tmp-')
    try:
        with os.fdopen(fd,'w',encoding='utf-8') as f: json.dump(obj,f)
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)

class StudioBridge:
    def __init__(self): self.revision=None; self.applied=None; self.error=None; self.task=None; self.rules=[]; self.rollback=None; self.metrics={}; self.instance=secrets.token_hex(8)
    def running(self): self.task=asyncio.create_task(self.watch())
    def done(self):
        if self.task: self.task.cancel()
    async def watch(self):
        while True:
            try:
                path=RUNTIME/'desired.json'
                if path.exists():
                    data=json.loads(path.read_text(encoding='utf-8')); rev=data['revision']
                    if rev!=self.revision:
                        self.revision=rev
                        try: self.apply(data); self.applied=rev; self.error=None
                        except Exception as e: self.error=str(e); log.error('Studio snapshot rejected: %s',e)
                atomic(RUNTIME/'status.json',dict(heartbeat=time.time(),instance=self.instance,revision=self.revision,applied=self.applied,error=self.error,rollback=self.rollback,metrics=self.metrics))
            except Exception as e: log.warning('Studio bridge: %s',e)
            await asyncio.sleep(1)
    def apply(self,data):
        cfg=data['config']
        if not set(cfg)<=LIVE: raise ValueError('Unsupported live option')
        check=validate_config(cfg)
        if check['errors']: raise ValueError('; '.join(check['errors']))
        new=[]
        for rule in data.get('advanced',[]):
            validate_advanced(rule); new.append((flowfilter.parse(rule['filter']),rule))
        # Options manager handles configure hooks and rollback on OptionsError.
        # Explicit snapshots only: missing keys are not changed.
        unsupported=[k for k in cfg if k not in ctx.options]
        if unsupported: raise ValueError('Not available in this proxy: '+', '.join(unsupported))
        baseline={"config":{k:copy.deepcopy(getattr(ctx.options,k)) for k in cfg},"advanced":[r for _,r in self.rules]}
        ctx.options.update(**cfg)
        self.rules=new; self.rollback=baseline; self.metrics={}
    def run(self,flow,direction):
        msg=flow.request if direction=='request' else flow.response
        if msg is None or msg.raw_content is None or not flow.live or flow.error: return
        for i,(filt,rule) in enumerate(self.rules):
            if rule['direction'] not in (direction,'both') or not filt(flow): continue
            try:
                started=time.monotonic(); body=msg.content
                if body is None or len(body)>1_000_000: continue
                out,n=apply_advanced(rule,body)
                if len(out)>2_000_000: raise ValueError("Studio addon output exceeds 2 MB")
                if n: msg.content=out
                m=self.metrics.setdefault(str(i+1),{"hits":0,"replacements":0,"errors":0,"last_match":None,"total_ms":0}); m["hits"]+=int(bool(n)); m["replacements"]+=n; m["total_ms"]+=round((time.monotonic()-started)*1000,3)
                if n: m["last_match"]=time.time()
            except (ValueError,TypeError,KeyError,RecursionError) as e:
                m=self.metrics.setdefault(str(i+1),{'hits':0,'replacements':0,'errors':0,'last_match':None,'total_ms':0}); m['errors']+=1; log.warning('Studio addon rule skipped: %s',e)
    def request(self,flow):
        if not flow.response: self.run(flow,'request')
    def response(self,flow): self.run(flow,'response')
addons=[StudioBridge()]
