"""Offline tools for Studio. Simulation never contacts an upstream or reads mapped files."""
import io, json, re, copy, importlib.metadata
from studio_core import (
    OUTPUT_LIMIT, apply_advanced, bounded_sub, decode, dump_yaml, parse_yaml, same_json,
    split_rule, strict_json, validate_advanced, validate_config,
)

def version():
    try: return importlib.metadata.version('mitmproxy')
    except importlib.metadata.PackageNotFoundError: return None

def render_roundtrip(config, source=''):
    if not source: return dump_yaml(config), []
    try:
        from ruamel.yaml import YAML
        old=parse_yaml(source)
        y=YAML(typ='rt'); y.preserve_quotes=True; y.width=4096; y.indent(mapping=2,sequence=4,offset=2)
        doc=y.load(source)
        if doc is None: return dump_yaml(config), []
        def merge(node, previous, current):
            if isinstance(previous,dict) and isinstance(current,dict):
                for key in list(previous):
                    if key not in current: del node[key]
                for key,val in current.items():
                    if key not in previous: node[key]=val
                    elif previous[key]!=val or type(previous[key])!=type(val): node[key]=merge(node[key],previous[key],val)
                return node
            if isinstance(previous,list) and isinstance(current,list):
                # Preserve comments on unchanged entries; changed entries are new values.
                import difflib
                sm=difflib.SequenceMatcher(a=[json.dumps(x,sort_keys=True) for x in previous],b=[json.dumps(x,sort_keys=True) for x in current],autojunk=False)
                for tag,a,b,c,d in reversed(sm.get_opcodes()):
                    if tag!='equal':
                        del node[a:b]
                        for i,v in enumerate(current[c:d]): node.insert(a+i,v)
                return node
            return current
        doc=merge(doc,old,config); out=io.StringIO(); y.dump(doc,out); text=out.getvalue()
        if json.dumps(parse_yaml(text),sort_keys=True)!=json.dumps(config,sort_keys=True): raise ValueError('Round-trip value mismatch')
        return text,[]
    except Exception as e: return dump_yaml(config), ['Comment-preserving rendering unavailable for this document; values retained. '+str(e)]

def regex_lab(data):
    pat=data.get('pattern',''); sample=data.get('sample',''); replacement=data.get('replacement','')
    if len(pat)>10000 or len(sample)>100000 or len(replacement)>10000: raise ValueError('Regex lab size limit exceeded')
    byte=data.get('bytes',True); flags=re.DOTALL if data.get('dotall',True) else 0
    if data.get('ignorecase'): flags|=re.I
    if data.get('multiline'): flags|=re.M
    convert=lambda s:s.encode() if byte else s
    rx=re.compile(convert(pat),flags); src=convert(sample)
    def txt(v): return v.decode(errors='replace') if isinstance(v,bytes) else v
    if byte and not sample.isascii():
        # Map UTF-8 offsets once. Interior byte matches highlight the containing character.
        positions = [0]
        for index, character in enumerate(sample):
            positions.extend([index] * (len(character.encode()) - 1))
            positions.append(index + 1)
        def span(m):
            start, end = m.span()
            stop = positions[end]
            if end > start and positions[end - 1] == stop:
                stop += 1
            return positions[start], stop
    else:
        def span(m):
            return m.span()

    target = convert(replacement)
    out,n = bounded_sub(rx, target if data.get('capture') else lambda _: target, src)
    matches=[]
    def excerpt(value):
        return None if value is None else txt(value[:500])

    for _,m in zip(range(200),rx.finditer(src)):
        start, end = span(m)
        matches.append({'start':start,'end':end,'text':excerpt(m.group()),'groups':[excerpt(x) for x in m.groups()[:20]], 'named':{k:excerpt(m.group(k)) for _,k in zip(range(20),rx.groupindex)}})
    return {'matches':matches,'count':n,'output':txt(out),'truncated':n>len(matches),'groups':rx.groups,'mode':'bytes' if byte else 'Unicode','note':'Byte matches inside UTF-8 characters are shown approximately in the text highlight.' if byte and not sample.isascii() else ''}

def candidates(data):
    yes=data.get('positive',[]); no=data.get('negative',[])
    if not yes or any(not isinstance(s,str) or not s for s in yes): raise ValueError('Provide nonempty positive examples')
    if len(yes)+len(no)>100 or any(len(s)>500 for s in yes+no): raise ValueError('Too many or too long examples')
    proposals=[]
    def add(p,description):
        if p not in [x['pattern'] for x in proposals] and all(re.fullmatch(p,x) for x in yes) and not any(re.fullmatch(p,x) for x in no): proposals.append(dict(pattern=p,description=description))
    add(r'\A(?:'+'|'.join(re.escape(s) for s in dict.fromkeys(yes))+r')\Z','Exact alternatives — matches only supplied positive examples.')
    chunks=[re.findall(r'\d+|[^\d]+',s) for s in yes]
    if all(len(c)==len(chunks[0]) for c in chunks):
        parts=[]
        for col in zip(*chunks):
            if all(x==col[0] for x in col): parts.append(re.escape(col[0]))
            elif all(x.isascii() and x.isdigit() for x in col): parts.append(r'\d+' if len({len(x) for x in col})>1 else r'\d{'+str(len(col[0]))+'}')
            else: parts.append('(?:'+'|'.join(re.escape(x) for x in dict.fromkeys(col))+')')
        add(r'\A'+''.join(parts)+r'\Z','Generalize numeric sections while retaining known text.')
    for p,d in [(r'\A[0-9]+\Z','Any ASCII integer'),(r'\A[A-Za-z]+\Z','ASCII letters'),(r'\A[A-Za-z0-9_-]+\Z','Identifier'),(r'\A[0-9a-fA-F]+\Z','Hexadecimal'),(r'\A\S+\Z','Non-whitespace token')]: add(p,d)
    return {'candidates':proposals,'note':'Candidates satisfy the supplied whole-string examples, not unseen cases. Add negative examples before using a generalized pattern.'}

def fixture_flow(f, phase):
    from mitmproxy import http, connection
    from urllib.parse import urlsplit
    u=urlsplit(f['url']); port=u.port or (443 if u.scheme=='https' else 80)
    flow=http.HTTPFlow(connection.Client(peername=('127.0.0.1',12345),sockname=('127.0.0.1',8080)),connection.Server(address=(u.hostname,port)))
    flow.request=http.Request.make(f['method'],f['url'],f['request_body'].encode(),headers=[(a.encode(),b.encode()) for a,b in f['request_headers']])
    if phase=='response': flow.response=http.Response.make(f['status'],f['response_body'].encode(),headers=[(a.encode(),b.encode()) for a,b in f['response_headers']])
    return flow

def match_filter(expr, f, phase):
    if not expr or expr=='~all': return True
    if not version(): raise ValueError('Install requirements-proxy.txt for real mitmproxy filter evaluation. Simulation refuses to guess.')
    from mitmproxy import flowfilter
    return bool(flowfilter.parse(expr)(fixture_flow(f,phase)))

def simulate(data):
    cfg=data['config']; adv=data.get('advanced',[]); f=copy.deepcopy(data['flow']); result=validate_config(cfg)
    if result['errors']: raise ValueError('; '.join(result['errors']))
    if not isinstance(adv, list): raise ValueError('Advanced rules must be a list')
    for rule in adv: validate_advanced(rule)
    required=['url','method','request_headers','response_headers','request_body','response_body','status']
    if not isinstance(f, dict) or not all(x in f for x in required): raise ValueError('Incomplete flow fixture')
    if any(not isinstance(f[x], str) for x in ('url','method','request_body','response_body')):
        raise ValueError('Fixture URL, method and bodies must be text')
    if type(f['status']) is not int or not 100 <= f['status'] <= 599:
        raise ValueError('Fixture status must be an integer from 100 to 599')
    if not re.fullmatch(r"[!#$%&'*+.^_`|~0-9A-Za-z-]+", f['method']):
        raise ValueError('Invalid HTTP method')
    from urllib.parse import urlsplit
    u=urlsplit(f['url'])
    if u.scheme not in ('http','https') or not u.hostname: raise ValueError('HTTP(S) URL required')
    for key in ('request_headers','response_headers'):
        if not isinstance(f[key],list) or any(not isinstance(x,list) or len(x)!=2 or not all(isinstance(v,str) for v in x) for x in f[key]): raise ValueError('Headers must be name/value pairs')
    events=[]; warnings=['Offline model: networking, streaming and external addons are outside the simulation.']
    incomplete = False
    def record(kind,i,phase,detail,count=None): events.append(dict(kind=kind,index=i+1,phase=phase,detail=detail,count=count))
    def matches(expr,kind,i,phase):
        nonlocal incomplete
        try:
            matched = match_filter(expr,f,phase)
        except Exception as e:
            incomplete = True
            record(kind,i,phase,'Not evaluated: '+str(e))
            return False
        if not matched and data.get('include_skips'):
            record(kind,i,phase,'Filter did not match')
        return matched
    # Connection decisions are reported, not emulated.
    for k in ('ignore_hosts','allow_hosts'):
        if cfg.get(k):
            incomplete = True
            warnings.append(k+': connection-level option not simulated')
    if cfg.get('stream_large_bodies') and (cfg.get('modify_body') or adv):
        incomplete = True
        warnings.append('Body rules may be skipped on streamed traffic.')
    for i,raw in enumerate(cfg.get('block_list',[])):
        p=split_rule('block_list',raw)
        if matches(p['filter'],'block_list',i,'request'):
            record('block_list',i,'request','Would block with '+p['replacement']); return {'flow':f,'events':events,'warnings':warnings,'blocked':int(p['replacement']),'incomplete':incomplete}
    for i,raw in enumerate(cfg.get('map_remote',[])):
        p=split_rule('map_remote',raw)
        if matches(p['filter'],'map_remote',i,'request'):
            f['url'],n=bounded_sub(re.compile(p['subject']),p['replacement'],f['url']); record('map_remote',i,'request','URL substitution',n)
    for i,raw in enumerate(cfg.get('map_local',[])):
        p=split_rule('map_local',raw)
        if matches(p['filter'],'map_local',i,'request') and re.search(p['subject'],f['url']):
            record('map_local',i,'request','Local mapping matched; contents not read'); return {'flow':f,'events':events,'warnings':warnings,'incomplete':True}
    for phase in ('request','response'):
        # Header filters are evaluated as a batch before changing headers.
        selected=[]
        for i,raw in enumerate(cfg.get('modify_headers',[])):
            p=split_rule('modify_headers',raw)
            if matches(p['filter'],'modify_headers',i,phase): selected.append((i,p))
        names={decode(p['subject']).decode().lower() for i,p in selected if not p['replacement'].startswith('@')}
        f[phase+'_headers']=[h for h in f[phase+'_headers'] if h[0].lower() not in names]
        for i,p in selected:
            if p['replacement'].startswith('@'):
                incomplete = True
                record('modify_headers',i,phase,'File replacement not evaluated'); continue
            name=decode(p['subject']).decode(); val=decode(p['replacement']).decode()
            if val: f[phase+'_headers'].append([name,val])
            record('modify_headers',i,phase,'Header set' if val else 'Header removed',None)
        for i,raw in enumerate(cfg.get('modify_body',[])):
            p=split_rule('modify_body',raw)
            if not matches(p['filter'],'modify_body',i,phase): continue
            if p['replacement'].startswith('@'):
                incomplete = True
                record('modify_body',i,phase,'File replacement not evaluated'); continue
            replacement = decode(p['replacement'])
            body,n=bounded_sub(re.compile(decode(p['subject']),re.S),lambda _:replacement,f[phase+'_body'].encode())
            f[phase+'_body']=body.decode(errors='replace'); record('modify_body',i,phase,'Applied transformation',n)
        for i,r in enumerate(adv):
            if r['direction'] not in (phase,'both') or not matches(r['filter'],'advanced',i,phase): continue
            try:
                body,n=apply_advanced(r,f[phase+'_body'].encode(),OUTPUT_LIMIT); f[phase+'_body']=body.decode(errors='replace'); record('advanced',i,phase,'Applied addon rule',n)
            except Exception as e:
                incomplete = True
                record('advanced',i,phase,'Skipped: '+str(e))
        if cfg.get('intercept') and cfg.get('intercept_active', True) and matches(cfg['intercept'],'intercept',0,phase): record('intercept',0,phase,'Would match breakpoint; no pause in offline model')
    return {'flow':f,'events':events,'warnings':warnings,'incomplete':incomplete}


def verify_fixture(data):
    expectation = data.get('expect')
    if not isinstance(expectation, dict) or expectation.get('kind') not in ('status', 'body', 'json'):
        raise ValueError('Choose a fixture assertion')
    kind, expected = expectation['kind'], expectation.get('value')
    if not isinstance(expected, str):
        raise ValueError('Expected value must be text')
    if kind == 'status' and not re.fullmatch(r'[1-5][0-9]{2}', expected):
        raise ValueError('Expected an HTTP status from 100 to 599')
    if kind == 'json':
        expected_json = strict_json(expected)
    result = simulate(data)
    if result['incomplete']:
        return {'outcome': 'incomplete', 'detail': 'Some rules could not be evaluated.', **result}
    if result.get('blocked') == 444:
        return {'outcome': 'fail', 'detail': 'The model closed the connection without a response.', **result}
    actual = result['flow']['response_body']
    if kind == 'status':
        actual = str(result.get('blocked', result['flow']['status']))
    elif result.get('blocked'):
        return {'outcome': 'incomplete', 'detail': 'Block rule responded before the body fixture. Generated body is outside the model.', **result}
    if kind == 'json':
        try:
            passed = same_json(strict_json(actual), expected_json)
        except (ValueError, RecursionError):
            passed = False
    else:
        passed = actual == expected
    detail = 'Assertion matched.' if passed else 'The response differs from the expected value.'
    return {'outcome': 'pass' if passed else 'fail', 'detail': detail, 'actual': actual, **result}

def audit(config):
    warnings=[]
    for k in ('modify_body','modify_headers','map_remote','map_local','block_list'):
        seen=set(); pairs={}
        values = config.get(k, [])
        if not isinstance(values, list): continue
        for i,raw in enumerate(values):
            try: p=split_rule(k,raw)
            except Exception: continue
            if raw in seen: warnings.append(f'{k}[{i+1}]: identical duplicate')
            seen.add(raw)
            key=(p['filter'],p['subject'])
            if key in pairs and pairs[key]!=p['replacement']: warnings.append(f'{k}[{i+1}]: same filter and subject, different replacement; inspect ordering')
            pairs[key]=p['replacement']
            if p['filter'] in ('','~all','~s','~q'): warnings.append(f'{k}[{i+1}]: broad scope; consider an exact host')
            if re.search(r'\([^)]*[+*][^)]*\)[+*{]',p['subject']): warnings.append(f'{k}[{i+1}]: nested repetition may be expensive (heuristic only)')
    return warnings
