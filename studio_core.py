"""Pure configuration and preview functions. No proxy or network side effects."""
import codecs
import json
import math
import re
import warnings
import yaml

NATIVE = ('modify_body','modify_headers','map_remote','map_local','block_list','ignore_hosts','allow_hosts')
LIVE = set(NATIVE) | {'intercept','intercept_active'}
OUTPUT_LIMIT = 1_000_000

class UniqueLoader(yaml.SafeLoader):
    pass

def mapping(loader, node, deep=False):
    loader.flatten_mapping(node)
    out = {}
    for key, value in node.value:
        k = loader.construct_object(key, deep=deep)
        if k in out: raise ValueError(f'Duplicate YAML key: {k}')
        out[k] = loader.construct_object(value, deep=deep)
    return out
UniqueLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, mapping)

def parse_yaml(text):
    cfg = yaml.load(text, Loader=UniqueLoader)
    if cfg is None: return {}
    if not isinstance(cfg,dict) or not all(isinstance(k,str) for k in cfg):
        raise ValueError('Configuration must be a YAML mapping with string keys.')
    # Reject non-string keys, cycles, and unsafe JavaScript integer values.
    remaining = 100_000

    def check(v, ancestors=frozenset()):
        nonlocal remaining
        remaining -= 1
        if remaining < 0 or len(ancestors) > 80:
            raise ValueError('YAML exceeds the expanded size or nesting limit')
        if isinstance(v,(dict,list)):
            if id(v) in ancestors: raise ValueError('Recursive YAML alias')
            ancestors=ancestors|{id(v)}
            if isinstance(v,dict):
                if not all(isinstance(k,str) for k in v): raise ValueError('All mapping keys must be strings')
                for x in v.values(): check(x,ancestors)
            else:
                for x in v: check(x,ancestors)
        elif type(v) is int and abs(v)>2**53-1: raise ValueError('Integer exceeds browser safe integer range')
    check(cfg)
    json.dumps(cfg, allow_nan=False, check_circular=True)
    return cfg


def bounded_sub(pattern, replacement, source, limit=OUTPUT_LIMIT):
    """Apply Python replacement semantics while bounding the accumulated output."""
    expand = not callable(replacement)
    if expand:
        pattern.sub(replacement, source[:0], count=1)  # validate even when there are no matches
    pieces = []
    size = previous = count = 0
    for match in pattern.finditer(source):
        start, end = match.span()
        value = match.expand(replacement) if expand else replacement(match)
        size += start - previous + len(value)
        if size > limit:
            raise ValueError('Replacement output exceeds size limit')
        pieces.extend((source[previous:start], value))
        previous = end
        count += 1
    if size + len(source) - previous > limit:
        raise ValueError('Replacement output exceeds size limit')
    pieces.append(source[previous:])
    return source[:0].join(pieces), count

class Dumper(yaml.SafeDumper):
    def ignore_aliases(self, data): return True

def dump_yaml(cfg):
    return yaml.dump(cfg, Dumper=Dumper, allow_unicode=True, sort_keys=False, default_flow_style=False, width=4096)

def decode(s):
    with warnings.catch_warnings():
        warnings.simplefilter('ignore', DeprecationWarning)
        return codecs.escape_decode(s)[0]

def split_rule(kind, raw):
    if kind in ('ignore_hosts','allow_hosts','intercept'):
        return {'filter': '', 'subject': raw, 'replacement': ''}
    if not isinstance(raw,str) or not raw: raise ValueError('Empty rule')
    sep=raw[0]
    if kind=='block_list':
        parts=raw[1:].split(sep,2)
        if len(parts)!=2: raise ValueError('Expected filter and status')
        return dict(filter=parts[0],subject='',replacement=parts[1])
    parts=raw[1:].split(sep,2)
    if len(parts)==2: return dict(filter='',subject=parts[0],replacement=parts[1])
    if len(parts)==3: return dict(filter=parts[0],subject=parts[1],replacement=parts[2])
    raise ValueError('Expected subject and replacement')

def validate_filter(f):
    if not f: return False
    try:
        from mitmproxy import flowfilter
    except ImportError:
        return False
    flowfilter.parse(f)
    return True

def validate_rule(kind, raw):
    p=split_rule(kind,raw); f,s,r=p['filter'],p['subject'],p['replacement']; notes=[]
    if kind=='intercept':
        if not validate_filter(s): notes.append('Filter grammar not checked: install mitmproxy in Studio environment.')
    elif kind in ('ignore_hosts','allow_hosts'): re.compile(s)
    else:
        if f and not validate_filter(f): notes.append('Filter grammar not checked: install mitmproxy in Studio environment.')
        if kind=='modify_body': re.compile(decode(s), re.DOTALL)
        if kind=='modify_headers':
            if not re.fullmatch(rb"[!#$%&'*+.^_`|~0-9A-Za-z-]+", decode(s)): raise ValueError('Invalid HTTP header name')
            if not r.startswith('@') and any(c in decode(r) for c in (b'\r',b'\n',b'\0')): raise ValueError('Invalid header value: contains control characters')
        if kind in ('modify_body','modify_headers'):
            if r.startswith('@'): notes.append('File replacement: path is resolved on the proxy machine, not read by Studio.')
            else: decode(r)
        if kind in ('map_remote','map_local'):
            rx=re.compile(s)
            if kind=='map_remote': rx.sub(r,'')
            elif not r: raise ValueError('Local path required')
            else: notes.append('Local path must exist on the proxy machine.')
        if kind=='block_list' and not 100<=int(r)<=599: raise ValueError('Expected HTTP status 100–599 (444 closes connection).')
    return notes

def validate_config(cfg):
    if not isinstance(cfg, dict):
        return {'errors': ['Configuration must be a mapping.'], 'notes': []}
    errors=[]; notes=[]
    for k in NATIVE:
        if k not in cfg: continue
        if not isinstance(cfg[k],list) or not all(isinstance(x,str) for x in cfg[k]): errors.append(f'{k}: expected list of strings'); continue
        for i,raw in enumerate(cfg[k]):
            try: notes.extend(f'{k}[{i+1}]: {n}' for n in validate_rule(k,raw))
            except Exception as e: errors.append(f'{k}[{i+1}]: {e}')
    if 'intercept_active' in cfg and type(cfg['intercept_active']) is not bool:
        errors.append('intercept_active: expected a boolean')
    expr = cfg.get('intercept')
    if expr is not None and not isinstance(expr, str):
        errors.append('intercept: expected a string or null')
    elif expr:
        try: notes.extend(validate_rule('intercept',expr))
        except Exception as e: errors.append(f'intercept: {e}')
    if cfg.get('modify_body') and cfg.get('stream_large_bodies'): notes.append('Streamed bodies are not modified by native modify_body.')
    if cfg.get('allow_hosts') and cfg.get('ignore_hosts'): notes.append('Both host allow and ignore lists are set; verify behavior in your proxy version.')
    return dict(errors=errors,notes=list(dict.fromkeys(notes)))

def pointer_parts(path):
    if path=='': return []
    if not path.startswith('/'): raise ValueError('JSON Pointer must start with / (or be empty for root)')
    if re.search(r'~(?![01])',path): raise ValueError('Invalid JSON Pointer escape')
    return [x.replace('~1','/').replace('~0','~') for x in path[1:].split('/')]

def strict_json(text):
    def invalid(value):
        raise ValueError(f'Invalid JSON number: {value}')

    def number(value):
        parsed = float(value)
        return parsed if math.isfinite(parsed) else invalid(value)

    def object_pairs(pairs):
        result = dict(pairs)
        if len(result) != len(pairs):
            raise ValueError('Duplicate JSON object key')
        return result

    return json.loads(text, parse_constant=invalid, parse_float=number, object_pairs_hook=object_pairs)


def same_json(a, b):
    if type(a) in (int, float) and type(b) in (int, float):
        return a == b
    if type(a) is not type(b):
        return False
    if isinstance(a, list):
        return len(a) == len(b) and all(same_json(x, y) for x, y in zip(a, b))
    if isinstance(a, dict):
        return a.keys() == b.keys() and all(same_json(a[k], b[k]) for k in a)
    return a == b


def json_replace(data,path,old,new,any_old=False):
    parts=pointer_parts(path)
    if not parts: return (new,1) if any_old or same_json(data,old) else (data,0)
    cur=data
    try:
        def key(obj,part):
            if isinstance(obj,list):
                if len(part) > len(str(len(obj))) or not re.fullmatch(r'0|[1-9][0-9]*',part): raise KeyError(part)
                return int(part)
            if isinstance(obj,dict): return part
            raise KeyError(part)
        for part in parts[:-1]: cur=cur[key(cur,part)]
        k=key(cur,parts[-1]); v=cur[k]
    except (KeyError,IndexError,TypeError): return data,0
    if any_old or same_json(v,old): cur[k]=new; return data,1
    return data,0

def validate_advanced(rule):
    if not isinstance(rule,dict): raise ValueError('Invalid addon rule')
    if rule.get('direction') not in ('request','response','both'): raise ValueError('Invalid direction')
    if not rule.get('filter') or rule['filter'].strip()=='~all': raise ValueError('Explicit scoped flow filter required for addon rules')
    validate_filter(rule['filter'])
    if rule['type']=='json_pointer':
        pointer_parts(rule['path']); strict_json(rule['old']); strict_json(rule['new'])
        if type(rule.get('any_old', False)) is not bool: raise ValueError('Invalid any_old flag')
    elif rule['type']=='capture':
        rx=re.compile(rule['pattern'].encode(),re.DOTALL); rx.sub(rule['replacement'].encode(),b'')
    else: raise ValueError('Unknown addon rule type')

def apply_advanced(rule, body, limit=2 * OUTPUT_LIMIT):
    if rule['type']=='json_pointer':
        obj=strict_json(body); obj,n=json_replace(obj,rule['path'],strict_json(rule['old']),strict_json(rule['new']),rule.get('any_old',False))
        out = json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode() if n else body
        if len(out) > limit: raise ValueError('Replacement output exceeds size limit')
        return out, n
    return bounded_sub(re.compile(rule['pattern'].encode(), re.DOTALL), rule['replacement'].encode(), body, limit)

def preview(data):
    kind=data['kind']; sample=data.get('sample',''); raw=data.get('raw',''); p=split_rule(kind,raw) if kind!='advanced' else None
    if kind not in (*NATIVE, 'intercept', 'advanced'): raise ValueError('Unknown rule type')
    if len(sample)>200000: raise ValueError('Sample limit: 200,000 characters')
    if len(raw)>100000: raise ValueError('Rule exceeds preview size limit')
    if kind=='advanced':
        r=data['rule']; validate_advanced(r); out,n=apply_advanced(r,sample.encode(),OUTPUT_LIMIT); return dict(output=out.decode(errors='replace'),count=n,notes=['Filter and direction are not evaluated in this isolated body preview.'])
    notes=validate_rule(kind,raw); s,r=p['subject'],p['replacement']; f=p['filter']
    if f: notes.append('Preview tests the transformation only, not whether a real flow matches its filter.')
    if kind=='modify_body':
        if r.startswith('@'): return dict(output=sample,count=None,notes=notes)
        rx=re.compile(decode(s),re.DOTALL); b=sample.encode(); replacement=decode(r)
        out,n=bounded_sub(rx,lambda _:replacement,b)
        matches=[dict(text=m.group()[:400].decode(errors='replace'),groups=[g[:200].decode(errors='replace') if g is not None else None for g in m.groups()[:20]]) for _,m in zip(range(30),rx.finditer(b))]
        return dict(output=out.decode(errors='replace'),count=n,matches=matches,notes=notes)
    if kind=='map_remote':
        out,n=bounded_sub(re.compile(s),r,sample); return dict(output=out,count=n,notes=notes)
    if kind=='modify_headers':
        if r.startswith('@'): return dict(output=sample,count=None,notes=notes)
        name=decode(s).decode(); value=decode(r).decode(); lines=sample.splitlines(); kept=[line for line in lines if line.partition(':')[0].lower()!=name.lower()]; n=len(lines)-len(kept)
        if value: kept.append(f'{name}: {value}')
        return dict(output='\n'.join(kept),count=n+(1 if value else 0),notes=notes)
    if kind in ('ignore_hosts','allow_hosts','map_local'):
        m=re.search(s,sample); return dict(output=(f'Matched. Local target: {r}' if kind=='map_local' else 'Matched host') if m else 'No match',count=int(bool(m)),notes=notes)
    if kind=='block_list': return dict(output=f'If filter matches: HTTP {r}' if r!='444' else 'If filter matches: close connection',count=None,notes=notes)
    return dict(output='Filter syntax check only; actual flow required.',count=None,notes=notes)
