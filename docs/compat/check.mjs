import assert from 'node:assert/strict';
import {once} from 'node:events';
import {fork, execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tag = 'v2026.12.04-226cd5681a34';
const work = mkdtempSync(join(tmpdir(), 'momo-compat-'));
const data = join(work, 'data');
const candidate = resolve(process.argv[2] || join(root, 'app'));
const baseline = process.argv[3] ? resolve(process.argv[3]) : join(work, 'app');

function extractTag() {
  const archive = join(work,'baseline.tar');
  execFileSync('git', ['archive','--format=tar','-o',archive,`refs/tags/${tag}`,'app'], {cwd:root});
  execFileSync('tar', ['-xf',archive,'-C',work]);
  rmSync(archive);
}

// Each stage runs in a fresh process. No concurrent writers, shared module caches or real archives.
async function run(app, stage) {
  const child = fork(new URL('./serve.mjs', import.meta.url), [app], {env:{...process.env, DATA_DIR:data}});
  const stopped = once(child, 'exit');
  try {
    const [port] = await Promise.race([once(child, 'message'), stopped.then(() => {throw Error('Server exited before listen');})]);
    const api = async (path, key, method='GET', body, expected=200) => {
      const response = await fetch(`http://127.0.0.1:${port}/api/${path}`, {
        method, headers:{'Content-Type':'application/json', ...(key && {Authorization:`Bearer ${key}`})},
        body:JSON.stringify(body), redirect:'error', signal:AbortSignal.timeout(30000)
      });
      const result = await response.json();
      assert.equal(response.status, expected, `${method} ${path}: expected ${expected}, got ${response.status} ${result.error || ''}`);
      return result;
    };
    return await stage(api);
  } finally {
    if (child.connected) child.disconnect();
    const [code] = await stopped;
    assert.equal(code, 0, 'Server failed');
  }
}

const row = (term,chapter,method) => ({term,chapterIds:[chapter],methodIds:[method],version:'mixed',count:1});
const request = {
  year:'2026', purpose:'check', order:'easy', maxLevel:4, includeAdapted:true, repeatPolicy:'new-only',
  quotaRows:[row('7a',10,'10-01'), row('8b',23,'normal-polygon-interior-sum')], requestId:'synthetic-mixed'
};
const withdrawn = '17-angle-sum-difference-construction';
const profilePath = id => join(data, `${id}.json`);
const flowFor = (api,{id,key}) => (path='', ...args) => api(`flow/profiles/${id}${path}`, key, ...args);

async function teach(flow, options) {
  let state = await flow();
  const first = await flow('/preview','POST',options);
  assert.equal(first.canGenerate, false);
  assert.ok(first.rows.some(r=>r.teachingGaps.length));
  assert.ok(first.rows.some(r=>r.prerequisiteGaps.length));
  await flow('/papers','POST',options,409);
  assert.deepEqual(await flow(),state);
  const taught = new Set();
  let preview = first;
  for (;;) {
    const gaps = preview.rows.flatMap(r => [
      ...r.prerequisiteGaps.flatMap(g=>g.missing),
      ...r.teachingGaps.flatMap(g=>g.methods.map(m=>({...m,term:r.term}))),
      ...r.questionTeachingGaps.methods
    ]);
    if (!gaps.length) break;
    const before = taught.size;
    for (const {term,id,unresolved} of gaps) {
      assert.ok(term && id && !unresolved);
      if (taught.has(`${term}:${id}`)) continue;
      state = await flow('/taught','PATCH',{term,year:options.year,methodId:id,taught:true,revision:state.revision});
      taught.add(`${term}:${id}`);
    }
    assert.ok(taught.size>before,'Teaching did not resolve gaps');
    preview = await flow('/preview','POST',options);
  }
  console.log(`${options.year} ${options.requestId}: confirmed ${taught.size} methods`);
  return preview;
}

function onlyKeys(value, allowed) {
  for (const field of Object.keys(value)) assert.ok(allowed.includes(field),`Unexpected student field ${field}`);
}
async function printView(flow, paper) {
  const view = await flow(`/papers/${paper.id}/student`);
  onlyKeys(view,['id','createdAt','count','term','scopeTitle','items']);
  assert.equal(view.count,paper.items.length);
  assert.deepEqual(view.items.map(q=>q.id),paper.items.map(q=>q.id));
  for (const [i,q] of view.items.entries()) {
    onlyKeys(q,['id','prompt','source','diagram','figure','table','options','studentContext','studentWorkspace']);
    onlyKeys(q.source,['book','term','page','pdf','number','kind','referenceOnly','subquestion','part','pdfPages']);
    if (q.table) onlyKeys(q.table,['headers','rows']);
    assert.equal(q.prompt,paper.items[i].prompt);
    assert.equal(q.diagram,paper.items[i].diagram || null);
  }
  assert.ok(!JSON.stringify(view).includes('TEACHER_ONLY'));
  return view;
}

// The December baseline already excludes these exercises. Model a pre-withdrawal snapshot
// offline, never injecting exercises into the live bank or depending on a real archive.
function addRetiredSnapshot(id) {
  const file = profilePath(id);
  const state = JSON.parse(readFileSync(file));
  const paper = {
    id:'F-0000000000000017', createdAt:'2025-10-10T00:00:00.000Z', contentVersion:'synthetic',
    options:{term:'7b',year:'2025',count:2,purpose:'check'}, scopeTitle:'合成历史卷',
    items:[1,2].map(n=>({
      id:`7b-adapted-${withdrawn}-ind-${n}`, sourceKey:`synthetic-${n}`, methodId:withdrawn,
      prompt:`历史作图练习 ${n}`, answer:'TEACHER_ONLY', source:{term:'7b',kind:'adapted',teacherNote:'TEACHER_ONLY'},
      methodSnapshot:{id:withdrawn,title:'历史作图方法',chapter:17},
      diagram:'data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L5 5" stroke="black"/></svg>').toString('base64')
    }))
  };
  state.papers.push(paper);
  state.revision++;
  writeFileSync(file,JSON.stringify(state));
  return paper;
}

async function seed(api) {
  const room = await api('rooms',null,'POST',{curriculumId:'6a',title:'合成课堂'},201);
  const {id,key} = await api('flow/profiles',null,'POST',{name:'合成档案'},201);
  const flow = flowFor(api,{id,key});
  const preview = await teach(flow,request);
  assert.equal(preview.canGenerate,true);
  const paper = await flow('/papers','POST',request,201);
  assert.deepEqual(paper.items.map(q=>q.source.term).sort(),['7a','8b']);
  assert.deepEqual(paper.items.map(q=>q.id).sort(),preview.selected.map(q=>q.id).sort());
  const student = await printView(flow,paper);
  const mark = {revision:0,entries:{[paper.items[0].id]:{status:'wrong',evidence:'合成错因'}}};
  const result = await flow(`/results/${paper.id}`,'PATCH',mark);
  assert.equal(result.revision,1);
  return {id,key,room,paper,student,result,mark};
}

async function resume(api, history) {
  const {id,room,paper,student,result,mark,retired} = history;
  const flow = flowFor(api, history);
  assert.deepEqual(await api(`rooms/${room.code}`,room.key),room.state);
  const classroom = await api(`rooms/${room.code}`,room.key,'PATCH',{board:'新版本板书'});
  assert.equal(classroom.board,'新版本板书');
  const before = readFileSync(profilePath(id),'utf8');
  assert.deepEqual((await flow()).results[paper.id],result);
  assert.deepEqual(await flow('/papers','POST',request),paper);
  assert.deepEqual(await printView(flow,paper),student);
  assert.deepEqual(await flow(`/papers/${retired.id}`),retired);
  const oldPrint = await printView(flow,retired);
  await api(`flow/profiles/${id}/papers/${paper.id}/student`,null,'GET',undefined,401);
  assert.equal(readFileSync(profilePath(id),'utf8'),before);

  const annual = {...request,year:'2027',requestId:'next-year'};
  const preview = await teach(flow,annual);
  assert.equal(preview.canGenerate,false);
  assert.equal(preview.rows[1].shortfall,1);
  const state = await flow();
  await flow('/papers','POST',annual,409);
  assert.deepEqual(await flow(),state);
  const repeats = await flow('/preview','POST',{...annual,repeatPolicy:'allow'});
  assert.equal(repeats.canGenerate,true);
  assert.ok(repeats.rows[1].eligible.some(q=>paper.items.some(old=>old.sourceKey===q.sourceKey)));
  const next = await flow('/papers','POST',{...annual,checkStage:'any'},201);
  assert.equal(next.items.length,2);
  assert.ok(next.items.every(q=>!paper.items.some(old=>old.sourceKey===q.sourceKey)));

  const disabled = {...request,year:'2027',quotaRows:[row('7b',17,withdrawn)],requestId:'retired'};
  const blocked = await teach(flow,disabled);
  assert.equal(blocked.canGenerate,false);
  assert.equal(blocked.rows[0].available,0);
  for (const checkStage of ['immediate','delayed']) await flow('/papers','POST',{...disabled,checkStage},409);

  const route = `/results/${paper.id}`;
  const correction = {revision:1,entries:{[paper.items[0].id]:{status:'partial',evidence:'更正'}}};
  const saved = await flow(route,'PATCH',correction);
  assert.equal(saved.revision,2);
  assert.equal(saved.history.length,2);
  assert.deepEqual(saved.history[0],result.history[0]);
  assert.deepEqual(saved.history[1].before,mark.entries);
  assert.deepEqual(saved.history[1].after,correction.entries);
  await flow(route,'PATCH',correction,409);
  const profile = await flow();
  assert.deepEqual(profile.results[paper.id],saved);
  assert.deepEqual(profile.papers,[paper,retired,next]);
  const report = await flow('/strategy?term=all&year=2026');
  assert.deepEqual([report.total,report.partial,report.wrong,report.unrecorded],[2,1,0,1]);
  return {classroom,profile,report,oldPrint,next,print:await printView(flow,next)};
}

async function rollback(api, history, current) {
  const {id,paper,retired,room,student} = history;
  const before = readFileSync(profilePath(id),'utf8');
  const flow = flowFor(api, history);
  assert.deepEqual(await flow(),current.profile);
  assert.deepEqual(await flow('/strategy?term=all&year=2026'),current.report);
  assert.deepEqual(await printView(flow,paper),student);
  assert.deepEqual(await printView(flow,retired),current.oldPrint);
  assert.deepEqual(await printView(flow,current.next),current.print);
  assert.deepEqual(await api(`rooms/${room.code}`,room.key),current.classroom);
  assert.equal(readFileSync(profilePath(id),'utf8'),before);
}

try {
  if (!process.argv[3]) extractTag();
  const history = await run(baseline,seed);
  history.retired = addRetiredSnapshot(history.id);
  const current = await run(candidate,api=>resume(api,history));
  await run(baseline,api=>rollback(api,history,current));
  console.log('PASS baseline → candidate → baseline: 3 papers, 6 items, 2 result revisions, 1 Room');
} finally {
  rmSync(work,{recursive:true,force:true});
}
