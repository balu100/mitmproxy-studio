'use strict';

Object.assign(labels,{lab:'Regex laboratory',filters:'Nested filters',http:'HTTP playground',profiles:'Profiles & history'});
Object.assign(help,{lab:'Build a Python regex with guided patterns, test it live, or learn from positive and negative examples.',filters:'Compose grouped AND / OR / NOT expressions without manually balancing parentheses.',http:'Test saved rules against an entire synthetic HTTP exchange. No upstream network traffic is sent.',profiles:'Manage local configurations and inspect acknowledged deployment status.'});




let lab={pattern:'"temperature"\\s*:\\s*-?\\d+(?=\\s*[,}])',replacement:'"temperature":25',sample:'{"temperature": 20, "other": 10}\n{"temperature":-5}',bytes:true,dotall:true,ignorecase:false,multiline:false,capture:false,positive:'item-123\nitem-4567',negative:'item-abc\norder-123'},labTimer,labSeq=0;
const labRecipes=[['Exact literal','Escape special characters and match the supplied text.'],['JSON key · specific value','Match a named JSON scalar and flexible whitespace.'],['JSON key · any value','Match a scalar of the chosen type.'],['Between delimiters','Match as little as possible between literal markers.'],['Integer','Signed decimal integer with token boundaries.'],['Decimal number','JSON-style number including exponent.'],['One of several alternatives','Match any supplied literal alternative.'],['Line starting with text','Match an entire line beginning with the given prefix.'],['Whitespace','Match one or more whitespace characters.'],['Named capture','Capture text between literal markers as a named group.']];
let recipe=0, recipeA='temperature',recipeB='20',recipeType='number';
function recipePattern(){let a=escRE(recipeA),b=escRE(recipeB),num='-?(?:0|[1-9]\\d*)(?:\\.\\d+)?(?:[eE][+-]?\\d+)?',values={boolean:'(?:true|false)',number:num,string:'"(?:\\\\["\\\\/bfnrt]|\\\\u[0-9a-fA-F]{4}|[^"\\\\\\x00-\\x1f])*"',null:'null'};switch(recipe){case 0:return a;case 1:return escRE(J(recipeA))+'\\s*:\\s*'+escRE(J(jsonScalar(recipeB)))+'(?=\\s*[,}\\]])';case 2:return escRE(J(recipeA))+'\\s*:\\s*'+values[recipeType]+'(?=\\s*[,}\\]])';case 3:return a+'.*?'+b;case 4:return '(?<![\\w.])-?\\d+(?![\\w.])';case 5:return '(?<![\\w.])'+num+'(?![\\w.])';case 6:return '(?:'+recipeA.split('\n').filter(Boolean).map(escRE).join('|')+')';case 7:return '(?m)^'+a+'[^\\r\\n]*';case 8:return '\\s+';case 9:return a+'(?P<value>.*?)'+b;}}
function explain(p){let out=[],i=0;const tok=[[/^\\[AbBZz]/,'Anchor or boundary'],[/^\\[dDsSwW]/,'Character class'],[/^\\./,'Escaped character'],[/^\(\?P<[^>]+>/,'Named capture'],[/^\(\?(?:[:=!]|<[=!])/,'Noncapturing group / assertion'],[/^\(\?[aiLmsux-]+[:)]/,'Inline flags'],[/^\[(?:\\.|[^\]\\])*\]/,'Character set'],[/^\{\d+(?:,\d*)?\}\??/,'Repetition range'],[/^[*+?]\??/,'Repetition'],[/^\|/,'Alternative'],[/^[()]/,'Group delimiter'],[/^[\^$]/,'Anchor'],[/^\./,'Wildcard']];while(i<p.length&&out.length<150){let rest=p.slice(i),hit=false;for(let [r,d] of tok){let m=r.exec(rest);if(m){out.push([m[0],d]);i+=m[0].length;hit=true;break}}if(!hit){let m=/^[^\\[\](){\}*+?|^$.]+/.exec(rest);let s=m?m[0]:rest[0];out.push([s,'Literal text / syntax']);i+=s.length}}return out}
function drawLab(){let root=$('workspace');root.innerHTML=`<div class="row lab-tools"><button id="openRegexRef">Regex reference</button></div><div class="panel"><h3>1 · Start with a pattern</h3><label>What do you want to match?</label><select id="recipe">${options(labRecipes.map((v,i)=>[String(i),v[0]]),String(recipe))}</select><p class="hint" id="recipeDesc"></p><div class="cols"><div><label id="recipeALabel">Text / field</label><textarea rows="2" id="recipeA">${E(recipeA)}</textarea></div><div><label>End marker / old JSON value</label><input id="recipeB" value="${E(recipeB)}"><label>JSON type</label><select id="recipeType">${options(['boolean','number','string','null'].map(k=>[k,k]),recipeType)}</select></div></div><pre id="recipePreview" class="output" style="margin:8px 0"></pre><button id="useRecipe" class="primary">Use generated pattern</button></div><div class="panel"><h3>2 · Experiment</h3><label for="labPattern">Python regular expression</label><textarea id="labPattern" rows="3" class="code" spellcheck="false">${E(lab.pattern)}</textarea><div class="row" style="margin:8px 0">${[['bytes','Byte regex'],['dotall','DOTALL'],['ignorecase','Ignore case'],['multiline','Multiline'],['capture','Expand captures']].map(([k,t])=>`<label class="check"><input type="checkbox" data-lab="${k}" ${lab[k]?'checked':''}>${t}</label>`).join('')}</div><label for="labReplacement">Replacement</label><textarea id="labReplacement" rows="2" class="code">${E(lab.replacement)}</textarea><label for="labSample">Test text</label><textarea id="labSample" rows="6" class="code" spellcheck="false">${E(lab.sample)}</textarea><div class="row" style="margin:8px 0"><button id="labRun">Run now</button><button id="labRule" class="primary">Create body rule</button><button id="labCopy">Copy regex</button></div><p id="labStatus" class="status"></p><label>Highlighted matches</label><pre id="labMatches" class="output"></pre><label>Replacement output</label><pre id="labOutput" class="output"></pre><details open><summary>Groups and named captures</summary><pre id="labGroups" class="output"></pre></details><details open><summary>Pattern explanation (token guide, not a complete parser)</summary><div id="labExplain" class="list"></div></details></div><div class="panel"><h3>3 · Generate from examples</h3><p class="hint">Provide one whole string per line. Exact alternatives and conservative generalizations are tested against your negative examples.</p><div class="cols"><div><label for="positive">Must match</label><textarea id="positive" rows="5" class="code">${E(lab.positive)}</textarea></div><div><label for="negative">Must not match</label><textarea id="negative" rows="5" class="code">${E(lab.negative)}</textarea></div></div><button id="generate" class="primary">Find candidate patterns</button><div id="candidateList" class="list"></div></div>`;
$('openRegexRef').onclick=()=>go('regex');
function recipeUpdate() {recipe=+$('recipe').value;recipeA=$('recipeA').value;recipeB=$('recipeB').value;recipeType=$('recipeType').value;$('recipeDesc').textContent=labRecipes[recipe][1];$('recipeA').parentElement.style.display=[4,5,8].includes(recipe)?'none':'';$('recipeALabel').textContent=recipe===6?'Alternatives (one per line)':([1,2].includes(recipe)?'JSON field name':([3,9].includes(recipe)?'Start marker':'Text / prefix'));$('recipeB').style.display=$('recipeB').previousElementSibling.style.display=[1,3,9].includes(recipe)?'':'none';$('recipeType').style.display=$('recipeType').previousElementSibling.style.display=recipe===2?'':'none';$('recipeB').parentElement.style.display=[1,2,3,9].includes(recipe)?'':'none';try{$('recipePreview').textContent=recipePattern();$('useRecipe').disabled=false}catch(e){$('recipePreview').textContent=e.message;$('useRecipe').disabled=true}}for(let k of ['recipe','recipeA','recipeB','recipeType'])$(k).oninput=recipeUpdate;recipeUpdate();$('useRecipe').onclick=()=>{$('labPattern').value=recipePattern();labUpdate()};
function labUpdate(){lab.pattern=$('labPattern').value;lab.replacement=$('labReplacement').value;lab.sample=$('labSample').value;for(let e of document.querySelectorAll('[data-lab]'))lab[e.dataset.lab]=e.checked;labSeq++;clearTimeout(labTimer);$('labStatus').textContent='Testing…';$('labExplain').innerHTML=explain(lab.pattern).map(([v,d])=>`<div class="row"><code>${E(v)}</code><span class="hint">${E(d)}</span></div>`).join('');labTimer=setTimeout(runLab,220)}for(let id of ['labPattern','labReplacement','labSample'])$(id).oninput=labUpdate;document.querySelectorAll('[data-lab]').forEach(x=>x.onchange=labUpdate);$('labRun').onclick=()=>{clearTimeout(labTimer);runLab()};$('labCopy').onclick=()=>copy(lab.pattern);$('labRule').onclick=()=>{if(!lab.bytes&&!confirm('Native and addon body rules use byte regex. Continue and verify the resulting byte pattern?'))return;let flags=(lab.ignorecase?'i':'')+(lab.multiline?'m':'');let p=(flags?'(?'+flags+')':'')+lab.pattern;if(!lab.dotall){let m=/^(?:\(\?[aiLmsux]+\))*/.exec(p)[0];p=m+'(?-s:'+p.slice(m.length)+')'};loadExample(lab.capture?{kind:'advanced',mode:'capture',pattern:p,capture:lab.replacement,sample:lab.sample}:{kind:'modify_body',mode:'regex',subject:p,replacement:lab.replacement,sample:lab.sample});if(!lab.bytes)$('draftError').textContent='Body rules use byte regex; verify Unicode semantics.'};
$('generate').onclick=async()=>{lab.positive=$('positive').value;lab.negative=$('negative').value;let dest=$('candidateList');dest.textContent='Testing candidates…';try{let r=await api('candidates',{positive:lab.positive.split(/\r?\n/).filter(Boolean),negative:lab.negative.split(/\r?\n/).filter(Boolean)});if(!dest.isConnected)return;dest.innerHTML='<p class="hint">'+E(r.note)+'</p>';if(!r.candidates.length)dest.append('No supported candidate satisfies all examples.');r.candidates.forEach(c=>{let b=document.createElement('button');b.textContent=c.pattern+' — '+c.description;b.onclick=()=>{$('labPattern').value=c.pattern;$('labSample').value=lab.positive.split(/\r?\n/).find(Boolean)||'';labUpdate()};dest.append(b)})}catch(e){dest.textContent=e.message}};labUpdate()}
async function runLab(){let seq=++labSeq;if(page!=='lab')return;try{let r=await api('regex_lab',lab);if(page!=='lab'||seq!==labSeq)return;$('labStatus').textContent=`${r.count} matches · ${r.groups} capture groups · Python ${r.mode}${r.truncated?' · display limited':''}${r.note?' · '+r.note:''}`;$('labStatus').className='good status';let out=$('labMatches');out.replaceChildren();let src=Array.from(lab.sample),last=0;for(let m of r.matches){if(m.start<last)continue;out.append(src.slice(last,m.start).join(''));let mark=document.createElement('mark');mark.textContent=src.slice(m.start,m.end).join('')||'▏';mark.title=J(m);out.append(mark);last=m.end}out.append(src.slice(last).join(''));$('labOutput').textContent=r.output;$('labGroups').textContent=r.matches.slice(0,30).map((m,i)=>`${i+1}: ${J(m.groups)} ${J(m.named)}`).join('\n')||'No matches'}catch(e){if(page!=='lab'||seq!==labSeq)return;$('labStatus').textContent=e.message;$('labStatus').className='bad status';for(let k of ['labMatches','labOutput','labGroups'])$(k).textContent=''}}
let groupTree={group:true,join:'&',not:false,children:[{op:'~s',value:'',not:false},{op:'~d',value:'^api\\.example\\.test$',not:false},{group:true,join:'|',not:false,children:[{op:'~m',value:'^GET$',not:false},{op:'~m',value:'^POST$',not:false}]}]};
function groupExpr(node){let s=node.group?'('+node.children.map(groupExpr).join(' '+node.join+' ')+')':node.op+(noarg.has(node.op)?'':' '+qFilter(node.value));if(node.group&&!node.children.length)throw Error('Empty condition group');return (node.not?'!':'')+s}
function drawGroups(){let root=$('workspace');root.innerHTML='<div class="panel"><div id="groupRoot"></div><label>Generated filter</label><pre class="output" id="groupExpr"></pre><div class="row" style="margin-top:8px"><button id="groupCopy">Copy expression</button><button class="primary" id="groupUse">Create body rule</button><button id="groupCheck">Validate upstream grammar</button></div><p id="groupStatus" class="hint"></p></div>';function refresh(){try{$('groupExpr').textContent=groupExpr(groupTree);$('groupStatus').textContent='';$('groupCopy').disabled=$('groupUse').disabled=false}catch(e){$('groupExpr').textContent=e.message;$('groupCopy').disabled=$('groupUse').disabled=true}}function build(node,parent,depth){let box=document.createElement('div');box.className=node.group?'filterGroup':'row filterLeaf';let controls=document.createElement('div');controls.className='row';box.append(controls);let not=document.createElement('label');not.className='check';not.innerHTML='<input type="checkbox"> NOT';not.firstChild.checked=node.not;not.firstChild.onchange=e=>{node.not=e.target.checked;refresh()};controls.append(not);if(node.group){let select=document.createElement('select');select.style.width='100px';select.innerHTML=options([['&','ALL / AND'],['|','ANY / OR']],node.join);select.onchange=()=>{node.join=select.value;refresh()};controls.append(select);for(let [name,isGroup] of [['+ Condition',false],['+ Group',true]]){let b=document.createElement('button');b.textContent=name;b.disabled=depth>=6&&isGroup;b.onclick=()=>{node.children.push(isGroup?{group:true,join:'&',not:false,children:[{op:'~m',value:'GET',not:false}]}:{op:'~m',value:'GET',not:false});drawGroups()};controls.append(b)}}else{let select=document.createElement('select');select.style.width='150px';select.innerHTML=options(ops,node.op);select.onchange=()=>{node.op=select.value;drawGroups()};controls.append(select);if(!noarg.has(node.op)){let val=document.createElement('input');val.style.flex='1';val.value=node.value;val.oninput=()=>{node.value=val.value;refresh()};controls.append(val)}}if(parent){let b=document.createElement('button');b.textContent='Remove';b.onclick=()=>{parent.children.splice(parent.children.indexOf(node),1);drawGroups()};controls.append(b)}if(node.group)for(let child of node.children)box.append(build(child,node,depth+1));return box}$('groupRoot').append(build(groupTree,null,0));refresh();$('groupCopy').onclick=()=>copy(groupExpr(groupTree));$('groupUse').onclick=()=>{loadExample({kind:'modify_body',filterMode:'custom',custom:groupExpr(groupTree),mode:'json',field:'theme',old:'"light"',new:'"dark"',sample:'{"theme":"light"}'})};$('groupCheck').onclick=async()=>{try{let r=await api('check',{config:{intercept:groupExpr(groupTree)}});$('groupStatus').textContent=[...r.errors,...r.notes].join('; ')||'Upstream grammar accepted'}catch(e){$('groupStatus').textContent=e.message}}}
const emptyCase = () => ({id:null,name:'',expect:{kind:'json',value:''}});
let caseDraft = emptyCase();
let fixture = {url:'https://api.example.test/v1/items',method:'GET',status:200,request_headers:'Accept: application/json',response_headers:'Content-Type: application/json',request_body:'',response_body:'{"theme":"light","temperature":20}'};
let simSeq = 0;
function packFixture(input) {
  const flow = clone(input);
  for (const key of ['request_headers','response_headers']) {
    flow[key] = flow[key].split(/\r?\n/).filter(line => line.trim()).map(line => {
      const separator = line.indexOf(':');
      if (separator <= 0) throw Error('Invalid header: ' + line);
      return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
    });
  }
  flow.status = Number(flow.status);
  if (!Number.isInteger(flow.status) || flow.status < 100 || flow.status > 599) {
    throw Error('HTTP status must be an integer from 100 to 599.');
  }
  const url = new URL(flow.url);
  if (!['http:','https:'].includes(url.protocol)) throw Error('Use an HTTP(S) URL.');
  return flow;
}

function drawHttp() {
  const root = $('workspace');
  const current = () => root.isConnected && page === 'http';
  root.innerHTML = `<section class="panel">
    <h3>Synthetic HTTP exchange</h3>
    <div class="three">
      <div><label for="fixtureMethod">Method</label><input id="fixtureMethod" data-fixture="method" value="${E(fixture.method)}"></div>
      <div><label for="fixtureStatus">Response status</label><input id="fixtureStatus" data-fixture="status" type="number" min="100" max="599" value="${E(fixture.status)}"></div>
      <div><label for="fixtureUrl">URL</label><input id="fixtureUrl" data-fixture="url" value="${E(fixture.url)}"></div>
    </div>
    <div class="cols">
      ${['request','response'].map(kind => `<section>
        <h3>${kind === 'request' ? 'Request' : 'Response'}</h3>
        <label for="${kind}Headers">Headers (one per line)</label>
        <textarea id="${kind}Headers" class="code" data-fixture="${kind}_headers" rows="3" spellcheck="false">${E(fixture[kind+'_headers'])}</textarea>
        <label for="${kind}Body">Body</label>
        <textarea id="${kind}Body" class="code" data-fixture="${kind}_body" rows="5" spellcheck="false">${E(fixture[kind+'_body'])}</textarea>
      </section>`).join('')}
    </div>
    <div class="row">
      <button class="primary" id="simulate">Run saved rule pipeline</button>
      <button id="audit">Check configuration conflicts</button>
      <label class="check"><input type="checkbox" id="showSkips"> Show skipped rules</label>
    </div>
    <p id="httpStatus" class="hint" role="status"></p>
  </section>
  <section class="panel">
    <div class="section-heading"><h3>HTTP test cases</h3><button id="runCases">Run all cases</button></div>
    <p class="hint">Save this exchange with an expected response. Cases run locally against the saved rules and travel with the project export.</p>
    <div class="cols">
      <div><label for="caseName">Case name</label><input id="caseName" maxlength="80" placeholder="Returns expected settings" value="${E(caseDraft.name)}"></div>
      <div><label for="caseKind">Assertion</label><select id="caseKind">${options([['json','Response JSON'],['body','Exact response body'],['status','Response status']],caseDraft.expect.kind)}</select></div>
    </div>
    <label for="caseValue">Expected value</label>
    <textarea id="caseValue" class="code" rows="3" spellcheck="false">${E(caseDraft.expect.value)}</textarea>
    <div class="row sample-actions">
      <button class="primary" id="saveCase">${caseDraft.id ? 'Update case' : 'Save as case'}</button>
      <button id="newCase" class="quiet" ${caseDraft.id ? '' : 'hidden'}>New case</button>
    </div>
    <p id="suiteStatus" class="hint" role="status"></p>
    <div id="caseList" class="list"></div>
  </section>
  <section class="panel">
    <details>
      <summary>Create a rule from response JSON</summary>
      <div id="httpTree" class="tree"></div>
      <div class="cols">
        <div><label for="httpPointer">Selected path</label><input id="httpPointer" readonly></div>
        <div><label for="httpNew">New JSON value</label><input id="httpNew" class="code"></div>
      </div>
      <button id="httpCreate" class="primary" disabled>Create rule from selected path</button>
    </details>
  </section>
  <section class="panel"><div class="cols">
    <div><h3>Rule trace</h3><div id="trace" class="list muted">Run the pipeline to see which rules applied.</div></div>
    <div><h3>Resulting exchange</h3><pre id="httpResult" class="output" tabindex="0"></pre></div>
  </div></section>`;

  const sequenceCurrent = seq => current() && seq === simSeq;
  const execute = async op => {
    const seq = ++simSeq;
    const statusBox = $('httpStatus');
    statusBox.className = 'hint';
    statusBox.textContent = op === 'audit' ? 'Checking configuration…' : 'Simulating…';
    $('trace').replaceChildren();
    $('httpResult').textContent = '';
    try {
      if (op === 'audit') {
        const result = await api(op, {config: state.config});
        if (!sequenceCurrent(seq)) return;
        $('trace').textContent = [...result.errors,...result.notes,...result.warnings].join('\n') || 'No obvious conflicts.';
        $('trace').style.whiteSpace = 'pre-wrap';
        statusBox.textContent = 'Conflict check completed.';
        return;
      }
      const result = await api(op, {config:state.config,advanced:state.advanced,flow:packFixture(fixture),include_skips:$('showSkips').checked});
      if (!sequenceCurrent(seq)) return;
      const label = result.incomplete ? 'Incomplete simulation.' : result.blocked === 444 ? 'Would close connection.' :
        result.blocked ? `Would return HTTP ${result.blocked}.` : 'Model completed.';
      statusBox.textContent = [label, ...result.warnings].join('\n');
      statusBox.className = 'hint ' + (result.incomplete ? 'warn' : 'good');
      $('trace').innerHTML = result.events.map(event => `<div class="example">
        <strong>${E(labels[event.kind] ?? event.kind)} #${event.index} · ${E(event.phase)}</strong>
        <p>${E(event.detail)}${event.count === null ? '' : ' · ' + event.count}</p>
      </div>`).join('') || 'No rules applied.';
      $('httpResult').textContent = JSON.stringify(result.flow, null, 2);
    } catch (error) {
      if (sequenceCurrent(seq)) {
        statusBox.className = 'hint bad';
        statusBox.textContent = error.message;
      }
    }
  };

  let selectedPath;
  let selectedValue;
  function refreshTree() {
    const tree = $('httpTree');
    tree.replaceChildren();
    selectedPath = undefined;
    $('httpCreate').disabled = true;
    $('httpPointer').value = $('httpNew').value = '';
    let sample;
    try { sample = JSON.parse(fixture.response_body); }
    catch { tree.textContent = 'Enter a JSON response body to browse its fields.'; return; }
    let count = 0;
    function walk(value, path, depth) {
      if (count++ >= 150 || depth > 50) return;
      const button = document.createElement('button');
      button.style.paddingLeft = `${Math.min(depth, 12) * 10 + 5}px`;
      button.textContent = `${path || '(root)'} = ${J(value).slice(0,110)}`;
      button.onclick = () => {
        selectedPath = path;
        selectedValue = value;
        $('httpPointer').value = path || '(root)';
        $('httpNew').value = J(value);
        $('httpCreate').disabled = false;
      };
      tree.append(button);
      if (value && typeof value === 'object') {
        for (const [key, next] of Object.entries(value)) {
          if (count >= 150) break;
          walk(next, path + '/' + key.replace(/~/g,'~0').replace(/\//g,'~1'), depth + 1);
        }
      }
    }
    walk(sample, '', 0);
  }
  root.querySelectorAll('[data-fixture]').forEach(element => element.oninput = () => {
    const key = element.dataset.fixture;
    fixture[key] = element.value;
    simSeq++;
    $('httpStatus').textContent = 'Exchange edited · run the pipeline to update results.';
    if (key === 'response_body') refreshTree();
  });
  refreshTree();
  $('httpCreate').onclick = () => {
    try {
      JSON.parse($('httpNew').value);
      const url = new URL(fixture.url);
      const prefix = url.origin + url.pathname;
      loadExample({kind:'advanced', mode:'json_pointer', target:'url', host:prefix, path:selectedPath,
        old:J(selectedValue), new:$('httpNew').value, sample:fixture.response_body});
    } catch (error) { notify(error.message); }
  };
  $('simulate').onclick = () => execute('simulate');
  $('audit').onclick = () => execute('audit');
  bindFixtures(root, current);
}

function bindFixtures(root, current) {
  const statusBox = $('suiteStatus');
  let results = new Map();
  let running = false;
  function drawCases() {
    const cases = state.fixtures;
    $('runCases').disabled = running || cases.length === 0;
    $('caseList').innerHTML = cases.map((item, index) => {
      const result = results.get(item.id);
      const label = result && {pass:'Passed',fail:'Failed',incomplete:'Incomplete',error:'Error'}[result.outcome];
      const tone = result?.outcome === 'pass' ? 'good' : result?.outcome === 'incomplete' ? 'warn' : 'bad';
      return `<div class="fixture-row example">
        <div><strong>${E(item.name)}</strong>
          <p class="hint">${E(item.flow.method)} · ${E(item.flow.url)}</p>
          ${result ? `<p class="hint ${tone}"><strong>${label}</strong> · ${E(result.detail)}</p>` : ''}
          ${result?.outcome === 'fail' && result.actual !== undefined ?
            `<details><summary>Actual and expected values</summary><pre class="output">${E(result.actual.slice(0, 3000))}</pre><pre class="output">${E(item.expect.value.slice(0, 3000))}</pre></details>` : ''}
        </div>
        <button data-load-case="${index}" ${running ? 'disabled' : ''}>Load</button>
        <button class="danger" data-delete-case="${index}" ${running ? 'disabled' : ''}>Delete</button>
      </div>`;
    }).join('') || '<p class="hint">No saved test cases.</p>';
    root.querySelectorAll('[data-load-case]').forEach(button => button.onclick = () => {
      const record = clone(cases[Number(button.dataset.loadCase)]);
      fixture = record.flow;
      caseDraft = {id: record.id, name: record.name, expect: record.expect};
      drawHttp();
      $('caseName').focus({preventScroll:true});
    });
    root.querySelectorAll('[data-delete-case]').forEach(button => button.onclick = () => {
      const index = Number(button.dataset.deleteCase);
      if (!confirm(`Delete HTTP test case "${cases[index].name}"?`)) return;
      snapshot();
      const [removed] = cases.splice(index, 1);
      results.delete(removed.id);
      changed();
      if (removed.id === caseDraft.id) {
        caseDraft = emptyCase();
        drawHttp();
      } else drawCases();
    });
  }
  function save() {
    try {
      const expect = {kind:$('caseKind').value, value:$('caseValue').value};
      const name = $('caseName').value.trim();
      if (!name) throw Error('Enter a case name.');
      if (expect.kind === 'json') JSON.parse(expect.value);
      if (expect.kind === 'status' && !/^[1-5][0-9]{2}$/.test(expect.value)) throw Error('Enter an HTTP status from 100 to 599.');
      packFixture(fixture);
      const index = state.fixtures.findIndex(item => item.id === caseDraft.id);
      if (index < 0 && state.fixtures.length >= 30) throw Error('The project can hold up to 30 HTTP cases.');
      const item = {id:index < 0 ? crypto.randomUUID() : caseDraft.id, name, flow:clone(fixture), expect};
      snapshot();
      if (index < 0) state.fixtures.push(item);
      else state.fixtures[index] = item;
      caseDraft = {id:item.id,name,expect};
      results.delete(item.id);
      changed();
      drawCases();
      $('saveCase').textContent = 'Update case';
      $('newCase').hidden = false;
      statusBox.className = 'hint good';
      statusBox.textContent = `Saved "${name}".`;
    } catch (error) {
      statusBox.className = 'hint bad';
      statusBox.textContent = error.message;
    }
  }
  $('saveCase').onclick = save;
  $('newCase').onclick = () => {
    caseDraft = emptyCase();
    drawHttp();
    $('caseName').focus({preventScroll:true});
  };
  for (const [id, key] of [['caseKind','kind'],['caseValue','value']]) {
    $(id).oninput = () => { caseDraft.expect[key] = $(id).value; };
  }
  $('caseName').oninput = () => { caseDraft.name = $('caseName').value; };
  $('runCases').onclick = async () => {
    if (running) return;
    const {config, advanced, fixtures} = clone(state);
    const version = workspaceVersion;
    running = true;
    $('saveCase').disabled = $('newCase').disabled = true;
    results.clear();
    drawCases();
    try {
      for (const [index, item] of fixtures.entries()) {
        if (!current() || version !== workspaceVersion) break;
        statusBox.className = 'hint';
        statusBox.textContent = `Running ${index + 1} of ${fixtures.length} · ${item.name}`;
        let result;
        try {
          result = await api('verify_fixture', {config,advanced,expect:item.expect,flow:packFixture(item.flow)});
        } catch (error) {
          result = {outcome:'error',detail:error.message};
        }
        if (!current() || version !== workspaceVersion) break;
        results.set(item.id,result);
        drawCases();
      }
      if (!current()) return;
      if (version !== workspaceVersion) {
        results.clear();
        statusBox.textContent = 'Workspace changed. Run the cases again.';
      } else {
        const count = outcome => [...results.values()].filter(result => result.outcome === outcome).length;
        statusBox.className = `hint ${count('pass') === fixtures.length ? 'good' : 'warn'}`;
        statusBox.textContent = `${count('pass')} passed · ${count('fail')} failed · ${count('incomplete')} incomplete · ${count('error')} errors`;
      }
    } finally {
      running = false;
      if (current()) {
        $('saveCase').disabled = $('newCase').disabled = false;
        drawCases();
      }
    }
  };
  drawCases();
}
let profiles={};try{profiles=JSON.parse(localStorage.getItem('mitm-studio-profiles-v5')||'{}')}catch{};function saveProfiles(){localStorage.setItem('mitm-studio-profiles-v5',J(profiles))}
async function drawProfiles(){let root=$('workspace');root.innerHTML=`<div class="panel"><h3>Named workspace snapshots</h3><p class="hint">Profiles are stored in this browser. Export a project for a portable backup.</p><div class="row"><input id="profileName" aria-label="Profile name" placeholder="Development / QA / staging" style="flex:1"><button id="profileSave" class="primary">Save current workspace</button></div><div class="list" id="profileList"></div></div><div class="panel"><h3>Proxy deployment history</h3><p class="hint">Published snapshots are recorded on disk. Rollback restores the actual values captured immediately before the most recent acknowledged deployment. It does not roll back external changes or a proxy restart reliably.</p><div class="row"><button id="refreshHistory">Refresh</button><button id="rollback" disabled>Roll back last applied revision</button></div><p id="historyStatus" class="hint"></p><div id="historyList" class="list"></div><h3 style="margin-top:14px">Addon rule metrics</h3><pre class="output" id="metrics"></pre><p id="versions" class="hint"></p></div>`;function list(){let d=$('profileList');d.replaceChildren();for(let [name,entry] of Object.entries(profiles)){let row=document.createElement('div');row.className='row example';let title=document.createElement('span');title.textContent=name+' · '+new Date(entry.date).toLocaleString();title.style.flex='1';row.append(title);for(let [t,fn] of [['Load',()=>{if(confirm('Replace workspace with '+name+'?')){snapshot();state={...clone(EMPTY),...clone(entry.state)};draft=null;sel=-1;changed();drawProfiles()}}],['Delete',()=>{if(confirm('Delete '+name+'?')){delete profiles[name];saveProfiles();list()}}]]){let b=document.createElement('button');b.textContent=t;b.onclick=fn;row.append(b)}d.append(row)}if(!d.children.length)d.textContent='No saved profiles.'}list();$('profileSave').onclick=()=>{let name=$('profileName').value.trim();if(!name)return;if(Object.hasOwn(profiles,name)&&!confirm('Overwrite profile?'))return;try{Object.defineProperty(profiles,name,{value:{date:Date.now(),state:clone(state)},enumerable:true,writable:true,configurable:true});saveProfiles();list()}catch(e){alert(e.message)}};async function refresh(){try{let [h,s,v]=await Promise.all([fetch('/api/history').then(r=>r.json()),fetch('/api/status').then(r=>r.json()),api('version')]);if(page!=='profiles'||!root.isConnected)return;$('historyStatus').textContent=s.connected?'Bridge connected · applied '+(s.status.applied||'none'):'Bridge not connected';$('historyList').innerHTML=h.entries.map(e=>`<div class="example"><strong>${E(e.revision)}</strong><p>${E(new Date(e.created*1000).toLocaleString())} · ${E(e.options.join(', '))} · ${e.advanced} addon rules</p></div>`).join('')||'No published revisions.';$('metrics').textContent=JSON.stringify(s.status.metrics||{},null,2);$('versions').textContent='Python '+v.python+' · '+(v.mitmproxy?'mitmproxy '+v.mitmproxy:'mitmproxy not installed in Studio environment');$('rollback').disabled=!(s.connected&&s.status.rollback_available&&s.status.applied===s.revision&&!s.status.error);$('rollback').onclick=async()=>{if(!confirm('Restore the values from immediately before revision '+s.revision+'?'))return;try{let r=await api('rollback',{expected:s.revision});$('historyStatus').textContent='Rollback published: '+r.revision+'; refresh for acknowledgment';$('rollback').disabled=true}catch(e){$('historyStatus').textContent=e.message}}}catch(e){if(page==='profiles')$('historyStatus').textContent=e.message}}$('refreshHistory').onclick=refresh;refresh()}
// Extra focused recipes: generic HTTP/JSON testing fixtures only.
const scalarExamples=[['enabled','false','true'],['cache','true','false'],['retry_count','1','3'],['timeout_ms','500','1500'],['page_size','10','50'],['temperature','-5','20'],['ratio','0.25','0.75'],['theme','"light"','"dark"'],['locale','"en"','"hu"'],['label','"old value"','"new value"'],['message','null','"Fixture message"'],['description','"unused"','null'],['level','"info"','"debug"'],['region','"eu"','"test"'],['sort_order','"asc"','"desc"'],['show_grid','false','true']];
for(let [field,old,newV] of scalarExamples)examples.push({id:'scalar-'+field,kind:'modify_body',title:'JSON field · '+field,desc:'Find the exact scalar value with flexible whitespace and a JSON delimiter check. Field names match at any depth.',mode:'json',field,old,new:newV,sample:'{\n  '+J(field)+' : '+old+',\n  "other": '+old+'\n}'});
const patternExamples=[['UUID','[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}','12345678-1234-abcd-9876-123456789abc','[uuid]','Fixed hexadecimal groups'],['ISO date','\\b\\d{4}-\\d{2}-\\d{2}\\b','2026-12-08','[date]','Shape only; does not validate the calendar'],['Clock time','\\b(?:[01]\\d|2[0-3]):[0-5]\\d\\b','09:30 and 25:00','[time]','Range-limited hours and minutes'],['Hex color','#[0-9a-fA-F]{6}\\b','#abcdef #123xyz','#ffffff','Six hexadecimal digits'],['Version number','\\bv?\\d+\\.\\d+\\.\\d+\\b','v1.2.3','v2.0.0','Escaped dots'],['Trailing spaces','(?m)[ \\t]+$','hello  \nworld\t','','Line-ending whitespace'],['Empty lines','(?m)^[ \\t]*\\r?\\n','a\n\n  \nb\n','','Optional CRLF'],['Tabs','\\t+','a\t\tb',' ','Collapse tabs'],['Repeated spaces',' {2,}','a    b',' ','Two or more spaces'],['Signed decimal','(?<![\\w.])-?\\d+(?:\\.\\d+)?(?![\\w.])','-2.5 and 10','0','Token boundary guards'],['Exponent number','-?\\d+(?:\\.\\d+)?[eE][+-]?\\d+','1.2e-5','0','Scientific notation'],['Quoted JSON string','"(?:\\\\.|[^"\\\\])*"','"a\\"b" and "c"','"text"','Escaped quote handling; broad string match'],['JSON null','\\bnull\\b','null nullify','false','Word boundaries'],['Line prefix','(?m)^INFO[^\\r\\n]*','INFO started\nWARN retry','INFO fixture','Multiline anchor'],['Line suffix','(?m)[^\\r\\n]*done$','task done\ntask pending','completed','End-of-line anchor'],['HTML tag content','<h1>.*?</h1>','<h1>Old</h1><h1>Another</h1>','<h1>Fixture</h1>','Lazy match, simple HTML only'],['Query value','(?<=page=)\\d+','?page=2&limit=10','1','Fixed-width lookbehind'],['Identifier','\\b[A-Za-z_][A-Za-z0-9_]*\\b','item_12','item_test','Character classes'],['Exact whole body','\\Aold\\Z','old','new','Absolute anchors'],['Entire body','\\A.*\\Z','multi\nline','fixture','DOTALL whole body'],['Optional suffix','\\bitem(?:-test)?\\b','item item-test','product','Optional group'],['Alternative status','\\b(?:pending|queued)\\b','pending queued complete','ready','Noncapturing alternatives'],['Negative lookahead','\\btest(?!ing)\\b','test testing','fixture','Reject suffix'],['Digits before unit','\\d+(?=ms\\b)','500ms 3s','100','Lookahead preserves unit'],['Digits after prefix','(?<=item-)\\d+','item-123','999','Lookbehind preserves prefix'],['Case-folded text','(?i)warning','WARNING warning','notice','Ignore ASCII case'],['Repeated word','\\b(\\w+)\\s+\\1\\b','hello hello world','hello','Backreference in pattern; literal replacement'],['Non-ASCII literal','café','café tea','coffee','UTF-8 byte sequence'],['CRLF','\\r\\n','a\r\nb','\n','Normalize line endings'],['IPv4 shape','\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b','192.0.2.1','[address]','Shape only; not octet validation'],['Port token','(?<=port=)\\d{1,5}\\b','port=8080','8765','One to five digits; not range validation'],['Percent value','\\d+(?:\\.\\d+)?(?=%)','12.5%','20','Keep percent delimiter'],['Path segment','/v[0-9]+/','/v1/items','/v2/','Versioned path'],['Escaped bracket','\\[DEBUG\\]','[DEBUG] hello','[TEST]','Literal brackets']];
for(let [title,subject,sample,replacement,desc] of patternExamples)examples.push({id:'rx-'+title,kind:'modify_body',title:'Regex · '+title,desc,mode:'regex',subject,replacement,sample});
for(let [header,value,direction] of [['X-Fixture','studio','response'],['Cache-Control','no-store','response'],['X-Request-ID','fixture-001','request'],['Accept-Language','en','request'],['X-Test-Mode','true','request'],['X-Deprecated','','response'],['Pragma','no-cache','request'],['X-Trace-Label','local','response']])examples.push({id:'header-'+header,kind:'modify_headers',title:'Header · '+header,desc:value?'Set the selected header on matching test traffic.':'Remove all values of the selected header.',subject:header,replacement:value,direction,sample:header+': old\nContent-Type: application/json'});
for(let [path,old,newV,sample] of [['/ui/locale','"en"','"hu"','{"ui":{"locale":"en"},"locale":"en"}'],['/items/0/quantity','1','2','{"items":[{"quantity":1},{"quantity":1}]}'],['/a~1b','false','true','{"a/b":false}'],['/a~0b','0','1','{"a~b":0}'],['/settings','{"theme":"light"}','{"theme":"dark"}','{"settings":{"theme":"light"}}'],['/values','[1,2]','[3,4]','{"values":[1,2]}'],['','"old"','"new"','"old"'],['/items/1','null','"fixture"','{"items":[null,null]}']])examples.push({id:'ptr-'+path,kind:'advanced',title:'JSON Pointer · '+(path||'(root)'),desc:'Exact structural replacement. RFC 6901 escaping: ~1 for slash and ~0 for tilde.',mode:'json_pointer',path,old,new:newV,sample});
for(let [code,description] of [['400','Bad request fixture'],['404','Missing resource fixture'],['409','Conflict fixture'],['429','Rate-limit fixture'],['500','Server error fixture'],['502','Upstream failure fixture']])examples.push({id:'status-'+code,kind:'block_list',title:'Block · '+description,desc:'Simulate an HTTP '+code+' for a fictional test endpoint.',replacement:code,host:'api.example.test/fixture',sample:'https://api.example.test/fixture'});

for(let [id,title,subject,replacement,sample,desc] of [
 ['api-prefix','Rewrite a resource prefix','^https://api\\.example\\.test/legacy/','https://api.example.test/current/','https://api.example.test/legacy/items','Rewrite the matched prefix; preserve remaining path.'],
 ['query-param','Rewrite a numeric query parameter','([?&]limit=)\\d+','\\g<1>25','https://api.example.test/items?limit=10','Capture the delimiter and name and retain them.'],
 ['scheme','Rewrite a fixture URL to HTTPS','^http://api\\.example\\.test/','https://api.example.test/','http://api.example.test/items','Change only the beginning of a URL.'],
 ['specific-path','Rewrite an exact route','^https://api\\.example\\.test/old$','https://api.example.test/new','https://api.example.test/old','Anchor both ends to avoid matching subpaths.']
])examples.push({id:'url-'+id,kind:'map_remote',title,desc,subject,replacement,sample,target:'host',host:'api.example.test'});

draw();renderYaml();
