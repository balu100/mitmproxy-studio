'use strict';
const TOKEN=document.querySelector('meta[name=studio-token]').content, $=id=>document.getElementById(id), E=(s='')=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), J=x=>JSON.stringify(x), clone=x=>JSON.parse(J(x)), native=['modify_body','modify_headers','map_remote','map_local','block_list','ignore_hosts','allow_hosts'], labels={modify_body:'Body replacements',modify_headers:'Header modifications',map_remote:'URL remaps',map_local:'Local mappings',block_list:'Block list',ignore_hosts:'Ignore hosts',allow_hosts:'Allow hosts',intercept:'Intercept',advanced:'Addon rules',options:'All options',batch:'Compare JSON',examples:'Example library',regex:'Regex reference'}, help={modify_body:'Change request or response content. Use a JSON field, literal text, or Python regex.',modify_headers:'Set or remove HTTP headers. An empty value removes the header.',map_remote:'Rewrite request URLs using Python regex substitutions. Capture references are supported here.',map_local:'Serve a file or directory from the proxy machine instead of the upstream resource.',block_list:'Return a chosen HTTP status for matching requests (444 closes the connection).',ignore_hosts:'Pass matching hosts through without interception. Match host/IP and optional port.',allow_hosts:'Only intercept matching hosts. Nonmatching traffic passes through.',intercept:'Pause matching flows in mitmweb or mitmproxy. This is not a request-blocking rule.',advanced:'Precisely select nested JSON values or use capture-group substitutions in bodies. Requires the Studio addon.',batch:'Paste before and after JSON. Studio generates rules for changed existing values, with no regex needed.',options:'Edit any native or custom option as YAML. Existing unrelated keys are retained when editing rules.',examples:'Ready-to-use recipes with explanations and sample input. All examples use fictional test hosts.',regex:'Learn Python regular expressions with runnable patterns.'};
const EMPTY = {config: {}, disabled: [], advanced: [], forms: {}, fixtures: []};
let state = clone(EMPTY), page = 'modify_body', sel = -1, draft = null, history = [], future = [];
let yamlText = '', yamlValid = false, draftPending = false, revision = 0, testRevision = 0;
let renderTimer, testTimer, toastTimer, tab = 'yaml', sample = '', rawMode = false;
let workspaceVersion = 0, ruleRequest = null;
const ICONS = {"modify_body":"M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4","modify_headers":"m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5","map_remote":"m10 13 4-4M7 16l-1 1a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m4 6a3 3 0 0 0 4 0l4-4a3 3 0 0 0-4-4l-1 1","map_local":"M3 6h7l2 2h9v12H3z","block_list":"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM6 6l12 12","advanced":"M3 4h6V2h4v2h6v5h2v4h-2v7h-5v-2a2 2 0 0 0-4 0v2H3v-6h2a2 2 0 0 0 0-4H3z","ignore_hosts":"M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6ZM4 20 20 4","allow_hosts":"M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6Zm7 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z","intercept":"M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8m-4-5v2","examples":"M3 5h6a3 3 0 0 1 3 3 3 3 0 0 1 3-3h6v14h-6a3 3 0 0 0-3 2 3 3 0 0 0-3-2H3zM12 8v12","lab":"m4 20 6-16m5 5v8m-3-2 6-4m-6 0 6 4m3-11-2 6","filters":"M3 4h18l-7 8v6l-4 2v-8z","http":"m4 6 6 6-6 6m8 1h8","batch":"M9 4H7a2 2 0 0 0-2 2v3l-2 3 2 3v3a2 2 0 0 0 2 2h2m6-16h2a2 2 0 0 1 2 2v3l2 3-2 3v3a2 2 0 0 1-2 2h-2","options":"M5 6h14M5 12h14M5 18h14m-9-14v4m5 2v4m-5 2v4","profiles":"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 3v6l4 2","file":"M5 2h9l5 5v15H5zM14 2v6h5","add":"M12 5v14M5 12h14","up":"m6 14 6-6 6 6","down":"m6 10 6 6 6-6","copy":"M8 7h12v14H8zM16 7V3H4v14h4","remove":"m6 6 12 12M6 18 18 6","undo":"M8 4 3 9l5 5M3 9h11a5 5 0 0 1 0 10h-3","redo":"m16 4 5 5-5 5m5-5H10a5 5 0 0 0 0 10h3","upload":"M12 16V4m-4 4 4-4 4 4M4 13v7h16v-7","save":"M4 3h13l3 3v15H4zM8 3v6h8V3M8 21v-7h8v7","download":"M12 4v12m-4-4 4 4 4-4M4 16v4h16v-4"};
function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
}
function notify(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2500);
}
for (const [id, name] of Object.entries({undo:'undo', redo:'redo', import:'upload', exportProject:'save', download:'download', copyYaml:'copy'})) {
  $(id).insertAdjacentHTML('afterbegin', icon(name));
}
try{let x=JSON.parse(localStorage.getItem('mitm-studio-v4')||'null');if(x&&validProject(x))state={...clone(EMPTY),...x}}catch{}
function api(op,data={}){return fetch('/api',{method:'POST',headers:{'Content-Type':'application/json','X-Studio-Token':TOKEN},body:J({op,...data})}).then(async r=>{let v=await r.json();if(v.error)throw Error(v.error);if(!r.ok)throw Error((v.errors||[]).join('\n')||'Request failed');return v})}
function snapshot(){history.push(clone(state));if(history.length>100)history.shift();future=[];buttons()}
function persist() {
  buttons();
  const status = $('saved');
  try {
    localStorage.setItem('mitm-studio-v4', J(state));
    status.textContent = 'Saved locally';
    status.classList.remove('bad');
  } catch {
    status.textContent = 'Storage unavailable';
    status.classList.add('bad');
  }
}
function buttons(){$('undo').disabled=!history.length;$('redo').disabled=!future.length}
function changed() {
  workspaceVersion++;
  persist();
  nav();
  renderYaml();
}
function undo(redo=false) {
  const [from, to] = redo ? [future, history] : [history, future];
  if (!from.length || !canLeave()) return;
  to.push(clone(state));
  state = from.pop();
  sel = -1;
  draft = null;
  rawMode = false;
  draw();
  changed();
}
$('undo').onclick=()=>undo();$('redo').onclick=()=>undo(true);buttons();
function arr(k=page){if(k==='advanced')return state.advanced;if(k==='intercept')return state.config.intercept?[state.config.intercept]:[];return Array.isArray(state.config[k])?state.config[k]:[]}
function setArr(a,k=page){if(k==='advanced')state.advanced=a;else if(k==='intercept'){state.config.intercept=a[0]||null;state.config.intercept_active=!!a[0]}else state.config[k]=a}
function nav() {
  const groups = [
    ['Rules', [...native.slice(0, 5), 'advanced']],
    ['Traffic selection', ['ignore_hosts', 'allow_hosts', 'intercept']],
    ['Workbench', ['examples', 'lab', 'filters', 'http', 'batch', 'options', 'profiles']],
  ];
  const rail = $('nav');
  const focus = rail.contains(document.activeElement) ? document.activeElement.dataset.nav : null;
  rail.innerHTML = groups.map(([group, keys]) =>
    `<div class="nav-group"><div class="group">${group}</div>${keys.map(k => {
      const current = page === k || (k === 'lab' && page === 'regex');
      const n = isRulePage(k) ? arr(k).length : 0;
      return `<button data-nav="${k}" ${current ? 'class="active" aria-current="page"' : ''}>
        ${icon(k)}<span>${labels[k]}</span>${n ? `<small aria-hidden="true">${n}</small>` : ''}
      </button>`;
    }).join('')}</div>`).join('');
  rail.querySelectorAll('[data-nav]').forEach(button => button.onclick = () => go(button.dataset.nav));
  if (focus) rail.querySelector(`[data-nav="${focus}"]`)?.focus({preventScroll: true});
}
function isRulePage(key) {
  return native.includes(key) || key === 'advanced' || key === 'intercept';
}

function isDraftDirty() {
  if (!draft) return false;
  try {
    return sel < 0 || J(compile(draft)) !== J(arr()[sel]) ||
      (page === 'intercept' && draft.intercept_active !== (state.config.intercept_active ?? true));
  } catch {
    return true;
  }
}

function canLeave() {
  if (isDraftDirty()) return confirm('Discard the unsaved rule draft?');
  if ($('yamlEdit')?.dataset.dirty) return confirm('Discard your uncommitted YAML edits?');
  return true;
}

function go(k) {
  if (k === page || !canLeave()) return;
  page = k;
  sel = -1;
  draft = null;
  rawMode = false;
  draw();
  renderYaml();
  if (k === 'options' || isRulePage(k)) setTab('yaml');
  $('main').focus({preventScroll: true});
  if (window.scrollY) window.scrollTo(0, 0);
}
function draw() {
  document.body.classList.toggle('wide-tool', ['lab','http','profiles','filters','batch','examples','regex'].includes(page));
  nav();
  $('main').innerHTML = `<div class="page-heading"><h2>${labels[page]}</h2><p class="muted">${help[page]}</p></div><div id="workspace"></div>`;
  if (isRulePage(page)) {
    drawRules();
    drawEditor();
  } else {
    setTestVisible(false);
    const tools = {lab: drawLab, filters: drawGroups, http: drawHttp, profiles: drawProfiles, batch: drawBatch, options: drawOptions};
    if (tools[page]) tools[page]();
    else drawExamples(page === 'regex');
  }
}
function split(k,s){if(['ignore_hosts','allow_hosts','intercept'].includes(k))return {filter:'',subject:s,replacement:''};if(!s)throw Error('Empty rule');let sep=s[0],parts=s.slice(1).split(sep);if(k==='block_list'){if(parts.length!==2)throw Error('Invalid block rule');return {filter:parts[0],subject:'',replacement:parts[1]}}if(parts.length===2)return {filter:'',subject:parts[0],replacement:parts[1]};if(parts.length>=3)return {filter:parts[0],subject:parts[1],replacement:parts.slice(2).join(sep)};throw Error('Invalid rule syntax')}
const escRE=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// mitmproxy decodes escape sequences for modify_body and modify_headers, NOT map_remote.
const enc=s=>s.replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/\r/g,'\\r').replace(/\t/g,'\\t');
function dec(s){return s.replace(/\\(\\|n|r|t|x[0-9a-fA-F]{2}|[0-7]{1,3}|a|b|f|v|'|")/g,(_,x)=>({'\\':'\\',n:'\n',r:'\r',t:'\t',a:'\x07',b:'\b',f:'\f',v:'\v',"'":"'",'"':'"'}[x]??String.fromCharCode(x[0]==='x'?parseInt(x.slice(1),16):parseInt(x,8))))}
function qFilter(s){if(typeof s !== 'string' || !s.trim())throw Error('Condition value is empty');if(!/[\s()~'"&|!]/.test(s))return s;return '"'+s.replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,'\\n').replace(/\r/g,'\\r').replace(/\t/g,'\\t')+'"'}
function pack(k,f,s,r){if(['ignore_hosts','allow_hosts','intercept'].includes(k))return s;let vals=k==='block_list'?[f||'~all',r]:f?[f,s,r]:[s,r];let sep=['|','/',';','§','!','%','#','^','`','¤','@',':',',','+','~'].find(c=>vals.every(v=>!v.includes(c)));if(!sep)throw Error('No safe delimiter available');return sep+vals.join(sep)}
function filterOf(d) {
  if (d.filterMode === 'custom') return d.custom.trim();
  let terms = [];
  if (d.direction === 'response') terms.push('~s');
  if (d.direction === 'request') terms.push('~q');
  const target = d.host.trim();
  if (target) {
    if (d.target === 'host') {
      if (/[\s/:@?#\\]/.test(target)) throw Error('Enter a bare hostname for Exact domain');
      const host = new URL('https://' + target).hostname;
      terms.push('~d ^' + escRE(host) + '$');
    } else if (d.target === 'url') {
      const explicitScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(target);
      const url = new URL(explicitScheme ? target : 'https://' + target);
      if (!['http:','https:'].includes(url.protocol)) throw Error('Enter an HTTP(S) URL prefix');
      if (url.username || url.password || url.search || url.hash) throw Error('Use URL regex for credentials, query, or fragment');
      terms.push('~u ' + qFilter('^' + escRE(url.origin + url.pathname)));
    } else {
      terms.push('~u ' + qFilter(target));
    }
  }
  for (const condition of d.conditions) {
    const value = noarg.has(condition.op) ? '' : ' ' + qFilter(condition.value);
    const expression = (condition.not ? '!' : '') + condition.op + value;
    if (condition.join === '|' && terms.length) terms = ['(' + terms.join(' & ') + ' | ' + expression + ')'];
    else terms.push(expression);
  }
  return terms.join(' & ') || '~all';
}
function defaultDraft(k=page){return {filterMode:'visual',direction:['map_remote','map_local','block_list'].includes(k)?'request':'response',target:k==='modify_body'?'host':'url',host:'api.example.test',intercept_active:true,conditions:[],custom:'',mode:k==='modify_body'?'json':k==='advanced'?'json_pointer':'regex',field:'is_special',old:'false',new:'true',subject:({modify_headers:'X-Debug-Mode',map_remote:'^https://api\\.example\\.test/v1/',map_local:'^https://api\\.example\\.test/config\\.json$',ignore_hosts:'^example\\.test(?::443)?$',allow_hosts:'^example\\.test(?::443)?$',intercept:'~q & ~d ^api\\.example\\.test$'})[k]||'',replacement:({modify_headers:'testing',map_remote:'https://api.example.test/v2/',map_local:'/srv/fixtures/config.json',block_list:'403'})[k]||'',path:'/ui/theme',any_old:false,pattern:'(item=)old',capture:'\\g<1>new',raw:''}}
const formKey=(k,r)=>J([k,r]);function fromRule(k,r){let saved=state.forms?.[formKey(k,r)];if(saved)return {...defaultDraft(k),...clone(saved)};let d=defaultDraft(k);if(k==='advanced')return {...d,mode:r.type,direction:r.direction,filterMode:'custom',custom:r.filter,path:r.path??d.path,old:r.old??d.old,new:r.new??d.new,any_old:!!r.any_old,pattern:r.pattern??d.pattern,capture:r.replacement??d.capture};let p=split(k,r);d.filterMode='custom';d.custom=p.filter;d.mode='regex';d.subject=['modify_body','modify_headers'].includes(k)?dec(p.subject):p.subject;d.replacement=['modify_body','modify_headers'].includes(k)&&!p.replacement.startsWith('@')?dec(p.replacement):p.replacement;d.file=p.replacement.startsWith('@')&&['modify_body','modify_headers'].includes(k);if(d.file)d.replacement=p.replacement.slice(1);d.raw=r;return d}
function jsonScalar(v){let x=JSON.parse(v);if(typeof x==='number'&&!Number.isFinite(x))throw Error('Use a finite number');if(x!==null&&typeof x==='object')throw Error('Use the JSON path addon for objects/arrays');return x}
function compile(d,k=page){if(rawMode&&k!=='advanced'){if(!d.raw)throw Error('Empty native rule');split(k,d.raw);return d.raw}if(k==='advanced'){let r={type:d.mode,direction:d.direction,filter:filterOf(d)};if(!r.filter||r.filter==='~all')throw Error('Scope addon rules to a host or explicit condition');if(d.mode==='json_pointer'){JSON.parse(d.old);JSON.parse(d.new);return {...r,path:d.path,old:d.old,new:d.new,any_old:d.any_old}}return {...r,pattern:d.pattern,replacement:d.capture}}if(['ignore_hosts','allow_hosts','intercept'].includes(k)){if(!d.subject)throw Error('Enter a host regex or filter');return d.subject}let f=filterOf(d),s=d.subject,r=d.replacement;if(k==='modify_body'){if(d.mode==='json'){if(!d.field)throw Error('Enter field name');let o=jsonScalar(d.old),n=jsonScalar(d.new);s=escRE(J(d.field))+'\\s*:\\s*'+escRE(J(o))+'(?=\\s*[,}\\]])';r=J(d.field)+':'+J(n)}else if(d.mode==='literal')s=escRE(s);if(!s)throw Error('Enter a pattern');let file=d.mode!=='json'&&d.file;if(!file&&r.startsWith('@'))throw Error('Native replacement starting with @ means file; use advanced capture mode for literal @');s=enc(s);r=file?'@'+r:enc(r)}else if(k==='modify_headers'){if(!s)throw Error('Header name required');if(!d.file&&r.startsWith('@'))throw Error('Use file mode for @path');s=enc(s);r=d.file?'@'+r:enc(r)}else if(k==='block_list'){if(!/^\d{3}$/.test(r))throw Error('Enter a three-digit HTTP status')}else if(!s||!r)throw Error('Pattern and destination required');return pack(k,f,s,r)}
function summarize(k,r){try{let f=state.forms?.[formKey(k,r)];if(f&&k==='modify_body'&&f.mode==='json')return [f.field+' · '+f.old+' → '+f.new,filterOf(f)];if(f&&k==='modify_body'&&f.mode==='literal')return [f.subject+' → '+f.replacement,filterOf(f)];if(k==='advanced')return [r.type==='json_pointer'?r.path:r.pattern,r.filter];let p=split(k,r);return [p.subject||'HTTP '+p.replacement,p.filter||'All flows']}catch{return [String(r),'Malformed rule — edit raw syntax']}}
function drawRules() {
  $('workspace').innerHTML = `<section class="panel rules-panel">
    <div class="section-heading">
      <h3>Saved rules</h3>
      <button id="add" class="primary">${icon('add')} Add rule</button>
      <button id="pickExample">${icon('examples')} Browse examples</button>
    </div>
    <div class="hint rule-count" id="ruleCount"></div>
    <div class="list" id="rules"></div>
  </section><div id="editor"></div>`;
  $('add').onclick = () => {
    if (!canLeave()) return;
    sel = -1;
    draft = defaultDraft();
    rawMode = false;
    sample = defaultSample();
    drawList();
    drawEditor();
    setTab('yaml');
    $('editorTitle').focus({preventScroll: true});
  };
  $('pickExample').onclick = () => go('examples');
  drawList();
}
function drawList() {
  const active = arr();
  const disabled = state.disabled.map((entry, index) => ({...entry, index})).filter(entry => entry.kind === page);
  const title = page === 'modify_body' ? 'No body rules yet' : 'No rules yet';
  $('ruleCount').textContent = active.length || disabled.length ? `${active.length} saved · ${disabled.length} disabled` : '';
  const control = (action, i, title, symbol, disabled=false) =>
    `<button data-action="${action}" data-index="${i}" title="${title}" aria-label="${title}" ${disabled ? 'disabled' : ''} ${['delete','drop'].includes(action) ? 'class="danger"' : ''}>${symbol ? icon(symbol) : title}</button>`;
  $('rules').innerHTML = (active.map((rule, i) => {
    const [title, filter] = summarize(page, rule);
    const detail = page === 'intercept' && state.config.intercept_active === false ? 'Paused · ' + filter : filter;
    return `<div class="rule ${sel === i ? 'selected' : ''}">
      <button class="pick" data-action="select" data-index="${i}" aria-pressed="${sel === i}"><span class="mono">${E(title || '(root)')}</span><small>${E(detail)}</small></button>
      <div class="row">
        ${control('up', i, 'Move up', 'up', i === 0)}
        ${control('down', i, 'Move down', 'down', i === active.length - 1)}
        ${page === 'intercept' ? '' : control('duplicate', i, 'Duplicate', 'copy')}
        ${control('disable', i, 'Disable')}
        ${control('delete', i, 'Delete', 'remove')}
      </div>
    </div>`;
  }).join('') + disabled.map(entry => `<div class="rule">
    <div><small>Disabled</small><div class="mono">${E(summarize(page, entry.value)[0])}</div></div>
    <div class="row">${control('enable', entry.index, 'Enable', null, page === 'intercept' && active.length > 0)}${control('drop', entry.index, 'Delete', 'remove')}</div>
  </div>`).join('')) || `<div class="empty">${icon('file')}<strong>${title}</strong><span class="muted">Create a rule or start from an example.</span></div>`;
  $('rules').querySelectorAll('[data-action]').forEach(button => {
    button.onclick = () => {
      const index = Number(button.dataset.index);
      const action = button.dataset.action;
      if ((action === 'select' && index === sel) || !canLeave()) return;
      const actions = {
        select: () => select(index),
        up: () => mutate(a => { [a[index - 1], a[index]] = [a[index], a[index - 1]]; }),
        down: () => mutate(a => { [a[index + 1], a[index]] = [a[index], a[index + 1]]; }),
        duplicate: () => mutate(a => a.splice(index + 1, 0, clone(a[index]))),
        disable: () => mutate(a => state.disabled.push({kind: page, value: a.splice(index, 1)[0]})),
        delete: () => mutate(a => a.splice(index, 1)),
        enable: () => mutate(a => a.push(state.disabled.splice(index, 1)[0].value)),
        drop: () => mutate(() => state.disabled.splice(index, 1)),
      };
      actions[action]();
    };
  });
}
function mutate(fn){snapshot();let a=clone(arr());fn(a);setArr(a);sel=-1;draft=null;drawRules();drawEditor();changed()}
function select(i) {
  sel = i;
  const rule = arr()[i];
  try {
    draft = fromRule(page, rule);
    rawMode = !!draft.savedRawMode;
    if (page !== 'advanced' && !rawMode && compile(draft) !== rule) rawMode = true;
  } catch {
    draft = defaultDraft();
    draft.raw = String(rule);
    rawMode = true;
  }
  if (page === 'intercept') draft.intercept_active = state.config.intercept_active ?? true;
  sample = defaultSample();
  drawList();
  drawEditor();
  setTab('test');
  $('editorTitle').focus({preventScroll: true});
}
function options(values,cur){return values.map(x=>{let [v,l]=Array.isArray(x)?x:[x,x];return `<option value="${E(v)}" ${v===cur?'selected':''}>${E(l)}</option>`}).join('')}
function inp(key,label,ph='',area=false){return `<div><label for="f_${key}">${E(label)}</label>${area?`<textarea spellcheck="false" class="code" id="f_${key}" data-key="${key}" placeholder="${E(ph)}">${E(draft[key]??'')}</textarea>`:`<input spellcheck="false" id="f_${key}" data-key="${key}" value="${E(draft[key]??'')}" placeholder="${E(ph)}">`}</div>`}
function selectField(key,label,values){return `<div><label for="f_${key}">${label}</label><select id="f_${key}" data-key="${key}">${options(values,draft[key])}</select></div>`}
const ops=[['~m','Method regex'],['~d','Domain regex'],['~u','URL regex'],['~c','Status code'],['~t','Content type'],['~tq','Request content type'],['~ts','Response content type'],['~h','Any header'],['~hq','Request header'],['~hs','Response header'],['~b','Any body'],['~bq','Request body'],['~bs','Response body'],['~src','Source address'],['~dst','Destination address'],['~comment','Comment'],['~marker','Marker'],['~meta','Metadata'],['~a','Asset'],['~http','HTTP'],['~dns','DNS'],['~tcp','TCP'],['~udp','UDP'],['~websocket','WebSocket'],['~marked','Marked'],['~replay','Replay'],['~replayq','Client replay'],['~replays','Server replay'],['~e','Error'],['~q','Request'],['~s','Response']];const noarg=new Set(['~a','~http','~dns','~tcp','~udp','~websocket','~marked','~replay','~replayq','~replays','~e','~q','~s']);
function filterUI(mode = '') {
  const d = draft;
  const custom = d.filterMode === 'custom';
  const directions = [['response','Response'],['request','Request'],['both','Both']];
  const matchDirection = selectField('direction', 'Direction', directions);
  const scope = custom ? mode + (page === 'advanced' ? matchDirection : '') : `<div class="${mode ? 'three' : 'cols'}">${mode}
    ${matchDirection}${inp('host', d.target === 'host' ? 'Exact domain' : d.target === 'url' ? 'URL prefix' : 'URL pattern', 'api.example.test')}
  </div>`;
  const conditions = d.conditions.map((condition, i) => `<div class="row condition-row">
    <select data-ci="${i}" data-ck="join" aria-label="Condition ${i + 1} join">${options([['&','AND'],['|','OR']], condition.join)}</select>
    <select data-ci="${i}" data-ck="op" aria-label="Condition ${i + 1} operator">${options(ops, condition.op)}</select>
    ${noarg.has(condition.op) ? '' : `<input data-ci="${i}" data-ck="value" aria-label="Condition ${i + 1} value" value="${E(condition.value ?? '')}" placeholder="Value / regex">`}
    <label class="check"><input type="checkbox" data-ci="${i}" data-ck="not" ${condition.not ? 'checked' : ''}> NOT</label>
    <button data-remove-condition="${i}" aria-label="Remove condition ${i + 1}">${icon('remove')}</button>
  </div>`).join('');
  return `${scope}<details id="filterDetails" ${custom || conditions ? 'open' : ''}>
    <summary>Traffic filter</summary>
    ${selectField('filterMode','Filter style',[['visual','Guided builder'],['custom','Custom mitmproxy expression']])}
    ${custom ? inp('custom','Flow filter','~s & ~d ^api\\.example\\.test$',true) :
      `${selectField('target','Target type',[['url','HTTP(S) URL prefix'],['host','Exact domain (HTTP + HTTPS)'],['regex','URL regex']])}
       <div id="conditions">${conditions}</div>
       <button id="addCondition">${icon('add')} Condition</button>
       <p class="hint">A blank target matches every domain. OR combines with the preceding expression and can broaden its scope.</p>`}
    <label for="filterPreview">Generated filter</label>
    <pre id="filterPreview" class="output" tabindex="0"></pre>
  </details>`;
}
function drawEditor() {
  const editor = $('editor');
  const oldDetails = $('filterDetails')?.open;
  setTestVisible(!!draft);
  if (!draft) {
    editor.replaceChildren();
    return;
  }
  const k = page;
  const simple = ['ignore_hosts','allow_hosts','intercept'].includes(k);
  let body = '';
  if (rawMode) {
    body = inp('raw','Native mitmproxy rule','|filter|pattern|replacement',true);
  } else if (simple) {
    body = inp('subject', k === 'intercept' ? 'Flow filter' : 'Host regex', '', true);
  } else {
    const mode = k === 'modify_body' ? selectField('mode', 'Mode', [['json','JSON scalar'],['literal','Literal text'],['regex','Python regex']]) : '';
    body += filterUI(mode);
    if (k === 'modify_body' && draft.mode === 'json') {
      body += `<div class="three">${inp('field','Field')}${inp('old','Old value')}${inp('new','New value')}</div>
        <p class="hint">Use booleans, numbers, null, or quoted strings. Use the addon to target a specific JSON path.</p>`;
    } else if (k === 'modify_body') {
      body += `<div class="cols">${inp('subject',draft.mode === 'literal' ? 'Find text' : 'Find regex','',true)}
        ${inp('replacement',draft.file ? 'Path on proxy' : 'Literal replacement','',true)}</div>
        <label class="check"><input type="checkbox" data-key="file" ${draft.file ? 'checked' : ''}> Read replacement from file (@path)</label>
        <p class="hint">Use an addon rule to expand capture groups in a body replacement.</p>`;
    } else if (k === 'advanced') {
      body += selectField('mode','Addon operation',[['json_pointer','Exact nested JSON path'],['capture','Regex with capture groups']]);
      body += draft.mode === 'json_pointer' ? `${inp('path','JSON Pointer','/ui/theme')}
        <div class="cols">${inp('old','Old JSON value')}${inp('new','New JSON value')}</div>
        <label class="check"><input type="checkbox" data-key="any_old" ${draft.any_old ? 'checked' : ''}> Replace any existing value</label>` :
        `<div class="cols">${inp('pattern','Python byte regex','',true)}${inp('capture','Python replacement (e.g. \\g<1>)','',true)}</div>`;
    } else if (k === 'modify_headers') {
      body += `<div class="cols">${inp('subject','Header name')}${inp('replacement',draft.file ? 'Path on proxy' : 'New value (blank removes)')}</div>
        <label class="check"><input type="checkbox" data-key="file" ${draft.file ? 'checked' : ''}> Read value from file</label>`;
    } else if (k === 'block_list') {
      body += inp('replacement','HTTP status','403');
    } else {
      body += `<div class="cols">${inp('subject','Request URL regex','',true)}
        ${inp('replacement', k === 'map_local' ? 'Local file / directory on proxy' : 'Replacement URL','',true)}</div>`;
    }
  }
  if (k === 'intercept') {
    body += `<label class="check"><input type="checkbox" data-key="intercept_active" ${draft.intercept_active ? 'checked' : ''}> Enable interception</label>`;
  }
  editor.innerHTML = `<section class="panel editor"><div class="section-heading">
    <h3 id="editorTitle" tabindex="-1">${sel < 0 ? 'New rule' : 'Edit rule ' + (sel + 1)}</h3>
    ${k === 'advanced' ? '' : `<button id="rawToggle">${rawMode ? 'Guided editor' : 'Raw native syntax'}</button>`}
    </div>${body}
    <label for="rawPreview">Generated rule</label>
    <pre class="output" id="rawPreview" tabindex="0"></pre>
    <div id="draftError" class="hint" role="status"></div>
    <div class="row editor-actions">
      <button class="primary" id="saveRule">${icon('save')}<span>${sel < 0 ? 'Save rule' : 'Save changes'}</span></button>
      <button id="cancelRule">${sel < 0 ? 'Cancel' : 'Close editor'}</button>
      <button id="copyRule">Copy rule</button>
      <button id="inspectSample">Sample test</button>
    </div></section>`;
  if (oldDetails && $('filterDetails')) $('filterDetails').open = true;
  editor.querySelectorAll('[data-key]').forEach(element => {
    const key = element.dataset.key;
    element.oninput = () => {
      draft[key] = element.type === 'checkbox' ? element.checked : element.value;
      if (['filterMode','mode','file','target'].includes(key)) {
        drawEditor();
        $('f_' + key)?.focus({preventScroll: true});
      } else updateDraft();
    };
  });
  editor.querySelectorAll('[data-ci]').forEach(element => {
    element.oninput = () => {
      const condition = draft.conditions[Number(element.dataset.ci)];
      const key = element.dataset.ck;
      condition[key] = element.type === 'checkbox' ? element.checked : element.value;
      if (key !== 'op') return updateDraft();
      if (noarg.has(condition.op)) delete condition.value;
      else condition.value ??= '';
      drawEditor();
      editor.querySelector(`[data-ci="${element.dataset.ci}"][data-ck="op"]`)?.focus({preventScroll: true});
    };
  });
  if ($('addCondition')) $('addCondition').onclick = () => {
    draft.conditions.push({op:'~m',value:'GET',join:'&',not:false});
    drawEditor();
    $('addCondition').focus({preventScroll: true});
  };
  editor.querySelectorAll('[data-remove-condition]').forEach(button => button.onclick = () => {
    draft.conditions.splice(Number(button.dataset.removeCondition), 1);
    drawEditor();
  });
  if ($('rawToggle')) $('rawToggle').onclick = () => {
    try {
      if (!rawMode) draft.raw = compile(draft);
      else {
        const enable = draft.intercept_active;
        draft = fromRule(k, draft.raw);
        draft.intercept_active = enable;
        draft.savedRawMode = false;
      }
      rawMode = !rawMode;
      drawEditor();
      $('rawToggle').focus({preventScroll: true});
    } catch (error) {
      notify(error.message);
    }
  };
  $('saveRule').onclick = saveRule;
  $('cancelRule').onclick = () => {
    draft = null;
    sel = -1;
    drawList();
    drawEditor();
    renderYaml();
    $('add').focus({preventScroll: true});
  };
  $('copyRule').onclick = () => {
    const rule = compile(draft);
    copy(typeof rule === 'string' ? rule : J(rule));
  };
  $('inspectSample').onclick = () => {
    setTab('test');
    $('sample').focus({preventScroll: true});
    $('outTest').scrollIntoView({block:'nearest'});
  };
  updateDraft();
}
function updateDraft() {
  if (!draft) return;
  const error = $('draftError');
  try {
    if ($('filterPreview')) $('filterPreview').textContent = filterOf(draft);
    const rule = compile(draft);
    $('rawPreview').textContent = typeof rule === 'string' ? rule : JSON.stringify(rule, null, 2);
    error.textContent = '';
    error.className = 'hint';
    $('saveRule').disabled = !!ruleRequest || !isDraftDirty();
    $('copyRule').disabled = false;
  } catch (exception) {
    if ($('filterPreview')) $('filterPreview').textContent = '';
    $('rawPreview').textContent = '';
    error.textContent = exception.message;
    error.className = 'bad hint';
    $('saveRule').disabled = true;
    $('copyRule').disabled = true;
  }
  scheduleTest();
  renderYaml();
}
async function saveRule() {
  if (ruleRequest || !draft) return;
  const form = draft, key = page, index = sel, version = workspaceVersion;
  const request = Symbol();
  const current = () => draft === form && page === key && sel === index && workspaceVersion === version;
  let committed = false;
  try {
    const rule = compile(form);
    const value = J(form);
    const rules = clone(arr());
    if (key === 'intercept') rules[0] = rule;
    else if (index < 0) rules.push(rule);
    else rules[index] = rule;
    const config = key === 'advanced' ? {} : key === 'intercept'
      ? {intercept: rule, intercept_active: form.intercept_active} : {[key]: [rule]};
    ruleRequest = request;
    $('saveRule').disabled = true;
    $('draftError').textContent = 'Validating rule…';
    const result = await api('check', {config, advanced: key === 'advanced' ? [rule] : []});
    if (!current() || J(form) !== value) return;
    if (result.errors.length) throw Error(result.errors.join('\n'));
    snapshot();
    setArr(rules);
    if (key === 'intercept') state.config.intercept_active = form.intercept_active;
    state.forms[formKey(key,rule)] = {...clone(form),raw: typeof rule === 'string' ? rule : '',savedRawMode:rawMode};
    sel = key === 'intercept' ? 0 : index < 0 ? rules.length - 1 : index;
    committed = true;
    changed();
    drawList();
    $('saveRule').querySelector('span').textContent = 'Save changes';
    $('cancelRule').textContent = 'Close editor';
    $('draftError').className = 'good hint';
    $('draftError').textContent = ['Rule saved.', ...result.notes].join(' ');
    notify('Rule saved');
  } catch (error) {
    if (current()) {
      $('draftError').className = 'bad hint';
      $('draftError').textContent = error.message;
    }
  } finally {
    if (ruleRequest === request) ruleRequest = null;
    if ($('saveRule') && !committed) {
      try { compile(draft); $('saveRule').disabled = !isDraftDirty(); }
      catch { $('saveRule').disabled = true; }
    }
  }
}
function defaultSample(){if(page==='modify_headers')return 'Content-Type: application/json\nX-Debug-Mode: production';if(['map_remote','map_local'].includes(page))return 'https://api.example.test/v1/config.json';if(['allow_hosts','ignore_hosts'].includes(page))return 'example.test:443';if(page==='advanced'&&draft?.mode==='capture')return 'item=old';if(page==='advanced')return '{\n  "ui": {"theme": "light"},\n  "theme": "light"\n}';if(page==='modify_body'&&draft?.mode==='json'){try{return JSON.stringify({[draft.field]:JSON.parse(draft.old),unchanged:true},null,2)}catch{}}return '{\n  "theme": "light",\n  "debug": false,\n  "temperature": 20\n}'}
function setTestVisible(on) {
  $('testEmpty').hidden = on;
  $('testFields').hidden = !on;
  if (on && $('sample').value !== sample) $('sample').value = sample;
  if (!on) {
    testRevision++;
    clearTimeout(testTimer);
  }
}
$('sample').oninput=()=>{sample=$('sample').value;scheduleTest();drawTree()};$('exampleSample').onclick=()=>{sample=defaultSample();$('sample').value=sample;scheduleTest();drawTree()};$('testNow').onclick=()=>runTest();function scheduleTest(){clearTimeout(testTimer);testRevision++;if(draft && tab === 'test')testTimer=setTimeout(runTest,280)}
async function runTest(){if(!draft)return;clearTimeout(testTimer);let id=++testRevision;try{let r=compile(draft);$('testState').textContent='Testing…';let res=await api('preview',{kind:page,sample,raw:typeof r==='string'?r:'',rule:typeof r==='object'?r:null});if(id!==testRevision)return;$('testState').textContent=res.count===null?'Preview only':`${res.count} match${res.count===1?'':'es'}`;$('testState').className=res.count?'good status':'status';$('testResult').textContent=res.output;$('testNotes').textContent=res.notes.join(' ');$('matches').textContent=res.matches?.length?'Matches: '+res.matches.map(m=>J(m.text)+(m.groups.length?' groups '+J(m.groups):'')).join(' · '):''}catch(e){if(id!==testRevision)return;$('testState').className='bad status';$('testState').textContent='Cannot test';$('testResult').textContent=e.message;$('testNotes').textContent='';$('matches').textContent=''}drawTree()}
function drawTree(){$('jsonTree').replaceChildren();if(!draft||!((page==='advanced'&&draft.mode==='json_pointer')||(page==='modify_body'&&draft.mode==='json')))return;let obj;try{obj=JSON.parse(sample)}catch{return}let title=document.createElement('label');title.textContent='Select a JSON value';$('jsonTree').append(title);let count=0;function walk(o,path,key){if(count++>150)return;if(path!==''||page==='advanced'){if(page==='advanced'||o===null||typeof o!=='object'){let b=document.createElement('button');b.textContent=(path||'(root)')+' = '+J(o).slice(0,100);b.onclick=()=>{if(page==='advanced'){draft.path=path;draft.old=J(o);draft.new=typeof o==='boolean'?J(!o):J(o)}else{draft.field=key;draft.old=J(o);draft.new=typeof o==='boolean'?J(!o):J(o)}drawEditor()};$('jsonTree').append(b)}}if(o&&typeof o==='object')for(let [k,v] of Object.entries(o))walk(v,path+'/'+k.replace(/~/g,'~0').replace(/\//g,'~1'),k)}walk(obj,'','')}
function setTab(key) {
  tab = key;
  for (const [k, suffix] of Object.entries({yaml:'Yaml',test:'Test',live:'Live'})) {
    const active = k === key;
    $('tab' + suffix).setAttribute('aria-selected', String(active));
    $('tab' + suffix).tabIndex = active ? 0 : -1;
    $('out' + suffix).hidden = !active;
  }
  if (key === 'test') scheduleTest();
  else clearTimeout(testTimer);
  if (key === 'live') status();
}
const inspectorTabs = [['yaml','tabYaml'],['test','tabTest'],['live','tabLive']];
inspectorTabs.forEach(([key,id], i) => {
  $(id).onclick = () => setTab(key);
  $(id).onkeydown = event => {
    const offsets = {ArrowLeft:-1, ArrowRight:1};
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? 2 :
      Object.hasOwn(offsets,event.key) ? (i + offsets[event.key] + 3) % 3 : -1;
    if (next < 0) return;
    event.preventDefault();
    setTab(inspectorTabs[next][0]);
    $(inspectorTabs[next][1]).focus();
  };
});
function renderCode(pre, text) {
  const fragment = document.createDocumentFragment();
  text.trimEnd().split('\n').forEach((line, i) => {
    const row = document.createElement('span');
    const number = document.createElement('span');
    const code = document.createElement('code');
    row.className = 'yaml-line';
    number.textContent = i + 1;
    number.setAttribute('aria-hidden', 'true');
    code.textContent = line;
    row.append(number, code);
    fragment.append(row);
  });
  pre.replaceChildren(fragment);
}

function renderYaml() {
  clearTimeout(renderTimer);
  const id = ++revision;
  yamlValid = false;
  draftPending = isDraftDirty() || !!$('yamlEdit')?.dataset.dirty;
  $('download').disabled = $('copyYaml').disabled = $('apply').disabled = true;
  const statusBox = $('yamlStatus');
  statusBox.className = 'status inspector-status';
  statusBox.textContent = 'Updating YAML…';
  renderTimer = setTimeout(async () => {
    const config = clone(state.config);
    const pending = draftPending;
    let validDraft = true;
    if (draft && pending && page !== 'advanced') {
      try {
        const compiled = compile(draft);
        if (page === 'intercept') {
          config.intercept = compiled;
          config.intercept_active = draft.intercept_active;
        } else {
          const rules = clone(arr());
          if (sel < 0) rules.push(compiled);
          else rules[sel] = compiled;
          config[page] = rules;
        }
      } catch {
        validDraft = false;
      }
    }
    try {
      const result = await api('render', {config, source: state.yamlSource || ''});
      if (id !== revision) return;
      if (!pending) yamlText = result.yaml;
      yamlValid = !result.errors.length && !pending;
      renderCode($('yamlOutput'), result.yaml);
      $('download').disabled = $('copyYaml').disabled = !yamlValid;
      statusBox.className = `status inspector-status ${result.errors.length ? 'bad' : pending ? 'warn' : 'good'}`;
      statusBox.textContent = result.errors.length ? 'Configuration contains rule errors' :
        pending ? (validDraft && page !== 'advanced' && page !== 'options' ? 'Draft YAML · save the rule to export' : 'Uncommitted edits · showing saved YAML') :
        result.notes.some(note => note.includes('Filter grammar not checked')) ? 'YAML ready · filter grammar unchecked' : 'Configuration is valid';
      $('validation').textContent = [...result.errors,...result.notes].join('\n');
      if ($('yamlEdit') && !$('yamlEdit').dataset.dirty) $('yamlEdit').value = yamlText;
      if (tab === 'live') status();
    } catch (error) {
      if (id !== revision) return;
      statusBox.textContent = error.message;
      statusBox.className = 'bad status inspector-status';
    }
  }, 150);
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    notify('Copied to clipboard');
  } catch {
    const field = document.createElement('textarea');
    field.value = text;
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    notify(copied ? 'Copied to clipboard' : 'Clipboard unavailable');
  }
}
function validFixtures(fixtures) {
  if (!Array.isArray(fixtures) || fixtures.length > 30) return false;
  const ids = new Set();
  return fixtures.every(item => {
    if (!item || typeof item.id !== 'string' || ids.has(item.id) ||
        typeof item.name !== 'string' || !item.name.trim() || item.name.length > 80 ||
        !item.expect || !['json','body','status'].includes(item.expect.kind) ||
        typeof item.expect.value !== 'string' || !item.flow ||
        !['url','method','request_headers','response_headers','request_body','response_body'].every(k => typeof item.flow[k] === 'string') ||
        !['number','string'].includes(typeof item.flow.status)) return false;
    ids.add(item.id);
    return true;
  });
}

function validProject(value) {
  const map = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  if (!map(value.config) || !Array.isArray(value.disabled) || !Array.isArray(value.advanced)) return false;
  if (value.forms !== undefined && (!map(value.forms) || Object.values(value.forms).some(form => !map(form)))) return false;
  if (value.yamlSource !== undefined && typeof value.yamlSource !== 'string') return false;
  if (!value.disabled.every(rule => map(rule) && isRulePage(rule.kind) &&
      (rule.kind === 'advanced' ? map(rule.value) : typeof rule.value === 'string'))) return false;
  if (!value.advanced.every(map)) return false;
  return value.fixtures === undefined || validFixtures(value.fixtures);
}

function download(name, text, type='text/plain') {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], {type}));
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importWorkspace() {
  const input = $('file');
  const file = input.files[0];
  if (!file) return;
  const version = workspaceVersion;
  try {
    if (file.size > 6_000_000) throw Error('Import limit: 6 MB for project JSON.');
    const text = await file.text();
    let value;
    try { value = JSON.parse(text); } catch { /* YAML can also use JSON syntax. */ }
    let next;
    if (value && Object.hasOwn(value, 'format') && String(value.format).startsWith('mitmproxy-studio-')) {
      if (value.format !== 'mitmproxy-studio-1') throw Error('Unsupported Studio project format.');
      if (!validProject(value)) throw Error('Invalid Studio project structure.');
      const {config, disabled, advanced, forms = {}, fixtures = [], yamlSource = ''} = value;
      next = {config, disabled, advanced, forms, fixtures, yamlSource};
    } else {
      if (file.size > 1_800_000) throw Error('Native YAML import limit: 1.8 MB.');
      const result = await api('parse', {yaml: text});
      next = {...clone(EMPTY), config: result.config, yamlSource: text};
    }
    if (workspaceVersion !== version) throw Error('The workspace changed during import. Try again.');
    if (!confirm('Replace the current workspace? You can undo this.')) return;
    snapshot();
    state = next;
    sel = -1;
    draft = null;
    rawMode = false;
    draw();
    changed();
    notify('Workspace imported');
  } catch (error) {
    alert(error.message);
  } finally {
    input.value = '';
  }
}

$('copyYaml').onclick = () => { if (yamlValid) copy(yamlText); };
$('download').onclick = () => { if (yamlValid) download('config.yaml', yamlText, 'text/yaml'); };
$('exportProject').onclick = () => download('studio-project.json', JSON.stringify({format:'mitmproxy-studio-1',...state},null,2), 'application/json');
$('import').onclick = () => $('file').click();
$('file').onchange = importWorkspace;
function drawOptions() {
  $('workspace').innerHTML = `<section class="panel">
    <div class="section-heading"><h3>Native YAML</h3><button id="resetYaml">Revert edits</button><button id="applyYaml" class="primary">Update workspace</button></div>
    <p class="hint">Studio preserves existing comments and formatting where possible. Startup options require validation by your proxy.</p>
    <textarea id="yamlEdit" class="code" rows="21" aria-label="Native YAML" spellcheck="false">${E(yamlText)}</textarea>
    <p id="yamlEditStatus" class="hint" role="status"></p>
  </section><section class="panel"><h3>Common settings</h3>
    <div class="cols" id="optionToggles"></div>
    <p class="hint">For the complete option inventory on your installed version, run <code>mitmdump --options</code>.</p>
    <a href="https://docs.mitmproxy.org/stable/concepts/options/" target="_blank" rel="noreferrer">Official option reference</a>
  </section>`;
  const field = $('yamlEdit');
  const statusBox = $('yamlEditStatus');
  const apply = $('applyYaml');
  const reset = $('resetYaml');
  const common = {anticache:'Anticache', anticomp:'Anticompression', http2:'HTTP/2', http3:'HTTP/3'};
  function drawToggles() {
    $('optionToggles').innerHTML = Object.entries(common).map(([key, title]) => {
      const configured = state.config[key];
      const label = configured === undefined ? 'Proxy default' : configured ? 'On' : 'Off';
      return `<button data-opt="${key}">${title} · ${label}</button>`;
    }).join('');
    $('optionToggles').querySelectorAll('button').forEach(button => button.onclick = () => {
      if (field.dataset.dirty) return notify('Apply or revert the YAML edits first.');
      snapshot();
      const key = button.dataset.opt;
      state.config[key] = !(state.config[key] ?? ['http2','http3'].includes(key));
      changed();
      drawToggles();
    });
  }
  drawToggles();
  field.oninput = () => { field.dataset.dirty = '1'; renderYaml(); };
  reset.onclick = () => {
    field.value = yamlText;
    delete field.dataset.dirty;
    statusBox.textContent = '';
    renderYaml();
  };
  apply.onclick = async () => {
    if (apply.disabled) return;
    const source = field.value, version = workspaceVersion;
    apply.disabled = true;
    try {
      const result = await api('parse', {yaml: source});
      if (!field.isConnected || version !== workspaceVersion || field.value !== source) return;
      if (result.errors.length) throw Error(result.errors.join('\n'));
      snapshot();
      state.config = result.config;
      state.yamlSource = source;
      delete field.dataset.dirty;
      changed();
      drawToggles();
      statusBox.className = 'hint good';
      statusBox.textContent = ['Configuration updated.', ...result.notes].join('\n');
    } catch (error) {
      if (field.isConnected) {
        statusBox.className = 'hint bad';
        statusBox.textContent = error.message;
      }
    } finally {
      apply.disabled = false;
    }
  };
}

let batchState={host:'api.example.test',direction:'response',mode:'precise',before:'{\n  "ui": {"theme": "light", "debug": false},\n  "temperature": 20\n}',after:'{\n  "ui": {"theme": "dark", "debug": true},\n  "temperature": 25\n}'};
function drawBatch() {
  const b = batchState;
  $('workspace').innerHTML = `<section class="panel"><h3>Target and rule style</h3>
    <div class="three">
      <div><label for="batchHost">Host or URL prefix</label><input id="batchHost" value="${E(b.host)}"></div>
      <div><label for="batchDirection">Direction</label><select id="batchDirection">${options([['response','Response'],['request','Request'],['both','Both']],b.direction)}</select></div>
      <div><label for="batchMode">Rule style</label><select id="batchMode">${options([['precise','Exact JSON paths (addon)'],['native','Native body rules']],b.mode)}</select></div>
    </div>
    <p class="hint">Native rules match by field name. Exact paths preserve unrelated fields with the same name.</p>
  </section><section class="panel"><h3>Before and after</h3><div class="cols">
    <div><label for="batchBefore">Original JSON</label><textarea class="code" id="batchBefore" rows="12" spellcheck="false">${E(b.before)}</textarea></div>
    <div><label for="batchAfter">Desired JSON</label><textarea class="code" id="batchAfter" rows="12" spellcheck="false">${E(b.after)}</textarea></div>
    </div><p class="hint">Compares existing values. Structural additions and removals are listed in the notes.</p>
  </section><section class="panel">
    <div class="section-heading"><h3>Proposed changes</h3><button id="batchAdd" class="primary">Add all rules</button></div>
    <div id="batchChanges" class="list"></div><p id="batchNotes" class="hint" role="status"></p>
  </section>`;
  for (const key of ['Host','Direction','Mode','Before','After']) {
    const field = $('batch' + key);
    field.oninput = () => {
      b[key.toLowerCase()] = field.value;
      refreshBatch();
    };
  }
  const button = $('batchAdd');
  let saving = false;
  button.onclick = async () => {
    if (saving) return;
    const version = workspaceVersion, form = J(b);
    saving = true;
    button.disabled = true;
    try {
      const proposed = makeBatch();
      if (!proposed.rules.length) return;
      const kind = b.mode === 'native' ? 'modify_body' : 'advanced';
      const result = await api('check', {
        config: kind === 'modify_body' ? {modify_body: proposed.rules} : {},
        advanced: kind === 'advanced' ? proposed.rules : [],
      });
      if (!button.isConnected || workspaceVersion !== version || J(b) !== form) return;
      if (result.errors.length) throw Error(result.errors.join('\n'));
      snapshot();
      setArr([...arr(kind), ...proposed.rules], kind);
      proposed.rules.forEach((rule, i) => {
        state.forms[formKey(kind,rule)] = {...proposed.forms[i],raw:typeof rule === 'string' ? rule : '',savedRawMode:false};
      });
      go(kind);
      changed();
      setTab('yaml');
      notify(`Saved ${proposed.rules.length} ${proposed.rules.length === 1 ? 'rule' : 'rules'}`);
    } catch (error) {
      if (button.isConnected) $('batchNotes').textContent = error.message;
    } finally {
      saving = false;
      if (button.isConnected && button.disabled) button.disabled = !$('batchChanges').querySelector('.rule');
    }
  };
  refreshBatch();
}
function makeBatch(){let b=batchState,notes=[],changes=[],rules=[],forms=[];let x=JSON.parse(b.before),y=JSON.parse(b.after);if(!b.host.trim())throw Error('Host is required');let keyCount=new Map();function scan(o){if(o&&typeof o==='object')for(let [k,v] of Object.entries(o)){if(!Array.isArray(o))keyCount.set(k,(keyCount.get(k)||0)+1);scan(v)}}scan(x);let scalar=v=>v===null||typeof v!=='object';function diff(a,c,path,key,array=false){if(J(a)===J(c))return;if(!scalar(a)&&!scalar(c)&&Array.isArray(a)===Array.isArray(c)){if(Array.isArray(a)&&a.length!==c.length){notes.push((path||'/')+': array length changed; skipped');return}for(let k of Object.keys(a)){if(!Object.hasOwn(c,k)){notes.push(path+'/'+k+': removed; skipped');continue}diff(a[k],c[k],path+'/'+k.replace(/~/g,'~0').replace(/\//g,'~1'),k,Array.isArray(a))}for(let k of Object.keys(c))if(!Object.hasOwn(a,k))notes.push(path+'/'+k+': added; skipped');return}if(b.mode==='native'&&(path===''||array||!scalar(a)||!scalar(c)||keyCount.get(key)!==1)){notes.push((path||'/')+': ambiguous or non-scalar; use exact JSON paths');return}let d={...defaultDraft(b.mode==='native'?'modify_body':'advanced'),host:b.host,target:'url',direction:b.direction,field:key,old:J(a),new:J(c),path};let oldRaw=rawMode;rawMode=false;try{rules.push(compile(d,b.mode==='native'?'modify_body':'advanced'));forms.push(d)}finally{rawMode=oldRaw}changes.push({path,old:J(a),new:J(c)})}diff(x,y,'','');return {rules,changes,notes,forms}}
function refreshBatch(){try{let x=makeBatch();$('batchChanges').innerHTML=x.changes.map(c=>`<div class="rule"><div><span class="mono">${E(c.path||'(root)')}</span><div class="hint">${E(c.old)} → ${E(c.new)}</div></div></div>`).join('')||'<p class="muted">No supported changes found.</p>';$('batchNotes').textContent=x.notes.join(' · ');$('batchAdd').disabled=!x.rules.length;$('batchAdd').textContent=`Add ${x.rules.length} rule${x.rules.length===1?'':'s'}`}catch(e){$('batchChanges').textContent='';$('batchNotes').textContent=e.message;$('batchAdd').disabled=true}}
const examples=[
{id:'bool',kind:'modify_body',title:'Switch a JSON boolean',desc:'Change a debug flag regardless of spaces, tabs or line breaks. No regex knowledge needed.',mode:'json',field:'debug',old:'false',new:'true',sample:'{\n  "debug" : false,\n  "other": false\n}'},
{id:'number',kind:'modify_body',title:'Change a number',desc:'Match the complete scalar, not the beginning of a longer number.',mode:'json',field:'temperature',old:'20',new:'25',sample:'{"temperature":20,"other":200}'},
{id:'string',kind:'modify_body',title:'Change a JSON string',desc:'Use JSON quotes around string values. Other field names are unchanged.',mode:'json',field:'theme',old:'"light"',new:'"dark"',sample:'{"theme": "light", "name": "light"}'},
{id:'null',kind:'modify_body',title:'Replace null with a value',desc:'Replace a literal JSON null with a test string.',mode:'json',field:'label',old:'null',new:'"preview"',sample:'{"label":null}'},
{id:'text',kind:'modify_body',title:'Replace literal text',desc:'Punctuation is escaped automatically; a dot is treated as a real dot.',mode:'literal',subject:'v1.0',replacement:'v2.0',sample:'release v1.0 and v1x0'},
{id:'spaces',kind:'modify_body',title:'Match flexible whitespace',desc:'\\s* means zero or more whitespace characters. Match a JSON key with any spacing.',mode:'regex',subject:'"debug"\\s*:\\s*false\\b',replacement:'"debug":true',sample:'{"debug" : false, "other":false}'},
{id:'digits',kind:'modify_body',title:'Match any integer',desc:'\\d+ matches one or more digits. A lookahead checks the JSON delimiter.',mode:'regex',subject:'"timeout"\\s*:\\s*\\d+(?=\\s*[,}])',replacement:'"timeout":30',sample:'{"timeout":120, "retry":3}'},
{id:'choices',kind:'modify_body',title:'Match one of several strings',desc:'(?:a|b) means either alternative; the group does not capture.',mode:'regex',subject:'"theme"\\s*:\\s*"(?:light|auto)"',replacement:'"theme":"dark"',sample:'{"theme":"auto"}'},
{id:'case',kind:'modify_body',title:'Case-insensitive text',desc:'(?i) enables case-insensitive matching in Python regex.',mode:'regex',subject:'(?i)hello',replacement:'Hi',sample:'HELLO, Hello, hello'},
{id:'html',kind:'modify_body',title:'Replace an HTML title',desc:'A lazy quantifier stops at the first closing title tag. Use for simple fixtures, not a general HTML parser.',mode:'regex',subject:'<title>.*?</title>',replacement:'<title>Local preview</title>',sample:'<html>\n<title>Old title</title>\n</html>'},
{id:'filebody',kind:'modify_body',title:'Read replacement from a file',desc:'Replace the complete body with file bytes. The file must exist on the proxy machine; preview does not read it.',mode:'regex',subject:'\\A.*\\Z',replacement:'/srv/fixtures/response.json',file:true,sample:'{"old":true}'},
{id:'header',kind:'modify_headers',title:'Set a response header',desc:'Adds or replaces a header. Useful for labeling test responses.',subject:'X-Debug-Mode',replacement:'testing',sample:'Content-Type: application/json\nX-Debug-Mode: production'},
{id:'removeheader',kind:'modify_headers',title:'Remove a request header',desc:'An empty replacement removes the matching header.',direction:'request',subject:'X-Test-Header',replacement:'',sample:'X-Test-Header: value\nAccept: application/json'},
{id:'redirect',kind:'map_remote',title:'Rewrite an API version',desc:'Replace only the matching URL prefix; the remainder is retained.',subject:'^https://api\\.example\\.test/v1/',replacement:'https://api.example.test/v2/',sample:'https://api.example.test/v1/items?limit=10'},
{id:'redirectcapture',kind:'map_remote',title:'Rewrite URL using captures',desc:'Unlike native body replacement, map_remote expands Python capture references.',subject:'^https://api\\.example\\.test/old/(.*)$',replacement:'https://api.example.test/new/\\g<1>',sample:'https://api.example.test/old/items/42'},
{id:'local',kind:'map_local',title:'Serve a local fixture',desc:'Replace an endpoint response with a fixture on the proxy filesystem.',subject:'^https://api\\.example\\.test/config\\.json$',replacement:'/srv/fixtures/config.json',sample:'https://api.example.test/config.json'},
{id:'block',kind:'block_list',title:'Simulate an unavailable endpoint',desc:'Return 503 without reaching the upstream server. Useful for testing retry behavior.',replacement:'503',host:'api.example.test/maintenance',sample:'https://api.example.test/maintenance'},
{id:'ignore',kind:'ignore_hosts',title:'Ignore a host',desc:'Match an exact hostname with an optional port. Ignored connections are not decrypted.',subject:'^static\\.example\\.test(?::443)?$',sample:'static.example.test:443'},
{id:'allow',kind:'allow_hosts',title:'Limit interception to a test host',desc:'Only matching host connections are intercepted.',subject:'^api\\.example\\.test(?::443)?$',sample:'api.example.test:443'},
{id:'break',kind:'intercept',title:'Break on POST requests',desc:'Pause requests to a test API for manual inspection.',subject:'~q & ~d ^api\\.example\\.test$ & ~m ^POST$',sample:''},
{id:'nested',kind:'advanced',title:'Change only one nested field',desc:'JSON Pointer targets /ui/theme without changing a different theme field. Requires the addon.',mode:'json_pointer',path:'/ui/theme',old:'"light"',new:'"dark"',sample:'{"ui":{"theme":"light"},"theme":"light"}'},
{id:'array',kind:'advanced',title:'Change an array element',desc:'JSON Pointer array indices start at zero. Change the second item only.',mode:'json_pointer',path:'/items/1/name',old:'"old"',new:'"new"',sample:'{"items":[{"name":"old"},{"name":"old"}]}'},
{id:'capture',kind:'advanced',title:'Preserve matched text with captures',desc:'Capture the prefix and reuse it with \\g<1>. This requires the addon for body replacement.',mode:'capture',pattern:'(item=)old',capture:'\\g<1>new',sample:'item=old; other=old'},
{id:'filter',kind:'modify_body',title:'Only JSON responses to GET requests',desc:'Combine exact domain, HTTP method and response content type. Use the guided filter builder.',mode:'json',field:'debug',old:'false',new:'true',target:'host',conditions:[{op:'~m',value:'^GET$',join:'&',not:false},{op:'~ts',value:'application/json',join:'&',not:false}],sample:'{"debug":false}'}
];
const regexRef=[['Literal dot','\\.','Match a real dot; an unescaped dot matches any character.','v1.0 v1x0','text'],['Whitespace','\\s*','Zero or more spaces, tabs or newlines.','a   b','spaces'],['Digits','\\d+','One or more digits.','timeout=120','digits'],['Word boundary','\\bfalse\\b','Match a complete word, not falsehood.','false falsehood','spaces'],['Alternative','(?:light|auto)','Match either light or auto, without creating a capture.','light auto dark','choices'],['Character class','[A-Za-z0-9_]','Match one of the listed character ranges.','abc_123','text'],['Negated class','[^"\\n]*','Match characters other than quote or newline.','hello" world','text'],['Lazy wildcard','.*?','Match as little as possible; useful between known delimiters.','<title>Hi</title>','html'],['Anchors','^...$','Start/end of text (or line with multiline flag).','abc','text'],['Absolute anchors','\\A.*\\Z','Start/end of the entire body.','line 1\nline 2','filebody'],['Lookahead','(?=\\s*[,}])','Require a delimiter without consuming it.','20,','digits'],['Case-insensitive','(?i)hello','Ignore ASCII case in byte regex.','HELLO hello','case'],['Capture groups','(item=)old → \\g<1>new','Reuse captured text with advanced body rules or URL rewrites.','item=old','capture']];
function loadExample(example) {
  if (!canLeave()) return;
  page = example.kind;
  sel = -1;
  rawMode = false;
  draft = {...defaultDraft(page), ...clone(example)};
  sample = example.sample ?? defaultSample();
  draw();
  setTab('test');
  $('editorTitle').focus({preventScroll: true});
  if (window.scrollY) window.scrollTo(0, 0);
}
function drawExamples(ref){let root=$('workspace');root.innerHTML=`<div class="row"><input id="searchExamples" aria-label="Search examples" placeholder="${ref?'Search regex syntax…':'Search examples: boolean, headers, whitespace…'}" style="flex:1"><select id="exampleCategory" aria-label="Example category" style="width:180px">${options([['all','All categories'],...Object.keys(labels).filter(k=>examples.some(e=>e.kind===k)).map(k=>[k,labels[k]])],'all')}</select></div>${ref?'<p class="hint" style="margin-top:12px">Patterns below are ordinary Python regex, not YAML-escaped syntax. Click an example to open a runnable rule.</p>':''}<div id="exampleList" class="list"></div>`;function drawE(){let q=$('searchExamples').value.toLowerCase(),cat=$('exampleCategory').value;let shown=ref?regexRef.map((r,i)=>({r,i})).filter(({r})=>r.join(' ').toLowerCase().includes(q)&&(cat==='all'||examples.find(e=>e.id===r[4])?.kind===cat)):examples.map((e,i)=>({e,i})).filter(({e})=>J(e).toLowerCase().includes(q)&&(cat==='all'||e.kind===cat));$('exampleList').innerHTML=shown.map(x=>ref?`<div class="example"><div class="row"><h3>${E(x.r[0])}</h3><div class="spacer"></div><button data-rx="${x.i}">Open pattern</button></div><div class="mono">${E(x.r[1])}</div><p>${E(x.r[2])}</p></div>`:`<div class="example"><div class="row"><h3>${E(x.e.title)}</h3><div class="spacer"></div><span class="tag">${labels[x.e.kind]}</span></div><p>${E(x.e.desc)}</p><div class="mono">${E(x.e.subject||x.e.pattern||x.e.path||x.e.field||x.e.replacement||'')} ${x.e.old!==undefined?' · '+E(x.e.old)+' → '+E(x.e.new):''}</div><button style="margin-top:8px" data-ex="${x.i}">Use this example</button></div>`).join('')||'<p class="muted">No matching examples.</p>';document.querySelectorAll('[data-ex]').forEach(b=>b.onclick=()=>loadExample(examples[+b.dataset.ex]));document.querySelectorAll('[data-rx]').forEach(b=>b.onclick=()=>{let r=regexRef[+b.dataset.rx];if(r[0]==='Capture groups'){loadExample(examples.find(e=>e.id==='capture'));return}loadExample({kind:'modify_body',mode:'regex',subject:r[1],replacement:'[MATCH]',sample:r[3]})})}$('searchExamples').oninput=drawE;$('exampleCategory').onchange=drawE;drawE()}
let connected = false, liveRevision = null, statusSequence = 0, publishing = false;
async function status() {
  const sequence = ++statusSequence;
  try {
    const response = await fetch('/api/status');
    if (!response.ok) throw Error('Bridge status unavailable');
    const result = await response.json();
    if (sequence !== statusSequence) return;
    const bridge = result.status;
    connected = result.connected;
    liveRevision = result.revision;
    const pending = !!liveRevision && bridge.revision !== liveRevision;
    const box = $('liveStatus');
    box.textContent = !connected ? 'Bridge disconnected' :
      pending ? 'Snapshot pending · waiting for the bridge' :
      bridge.error ? 'Snapshot rejected · ' + bridge.error :
      bridge.applied === liveRevision && liveRevision ? 'Snapshot applied · ' + liveRevision :
      'Bridge connected · no snapshot published';
    box.className = 'output ' + (!connected || pending ? 'muted' : bridge.error ? 'bad' : 'good');
    $('apply').disabled = publishing || !connected || pending || !$('confirmApply').checked || draftPending || !yamlValid;
  } catch {
    if (sequence !== statusSequence) return;
    connected = false;
    $('liveStatus').textContent = 'Bridge status unavailable';
    $('apply').disabled = true;
  }
}
$('confirmApply').onchange = status;
$('apply').onclick = async () => {
  if (publishing || !connected || !$('confirmApply').checked || draftPending || !yamlValid) return;
  if (!confirm('Apply the saved native rule options and addon rules to the connected proxy?')) return;
  publishing = true;
  $('apply').disabled = true;
  const box = $('applyResult');
  box.className = 'hint';
  box.textContent = 'Publishing snapshot…';
  try {
    const result = await api('publish', {config:state.config,advanced:state.advanced,expected:liveRevision});
    box.textContent = 'Published ' + result.revision + ' · waiting for bridge acknowledgment.';
    $('confirmApply').checked = false;
  } catch (error) {
    box.className = 'hint bad';
    box.textContent = error.message;
  } finally {
    publishing = false;
    status();
  }
};
setInterval(() => { if (tab === 'live' && !document.hidden) status(); }, 1200);
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();if(draft&&$('saveRule')&&!$('saveRule').disabled)saveRule();else if(page==='options'&&$('applyYaml'))$('applyYaml').click()}});
