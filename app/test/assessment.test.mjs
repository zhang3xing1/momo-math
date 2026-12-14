import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createApp } from '../server.mjs';
import { buildAssessment, assessmentCatalog, renderStudentPaper } from '../assessment.mjs';

const options = { chapters: [5, 7, 6], purpose: 'check', count: 14, maxLevel: 3, reuse: 'avoid', methodIds: [] };
const emptyRoom = () => ({ assessments: [], responses: [], progress: {}, exposureHistory: {} });

test('chapter scope, method coverage, figures and student copy', () => {
  const paper = buildAssessment(options, emptyRoom());
  assert.equal(paper.items.length, 14);
  assert.equal(new Set(paper.items.map(q => q.group)).size, 12);
  assert.equal(new Set(paper.items.map(q => q.id)).size, 14);
  assert.ok(paper.items.every(q => q.level <= 3));
  const single = buildAssessment({ ...options, chapters: [7], count: 5 }, emptyRoom());
  assert.ok(single.items.every(q => q.chapter === 7));
  assert.ok(single.coverage.some(m => m.status !== 'sampled-twice'));
  const html = renderStudentPaper(paper);
  assert.ok(!html.includes('methodEvidence') && !html.includes('参考答案') && !html.includes('<script'));
  assert.ok(paper.items.some(q => q.diagram));
  for (const q of paper.items) {
    assert.ok(q.prompt && q.answer && q.methodEvidence && q.methodId && q.sourceKey);
    if (q.diagram) assert.ok(html.includes(q.diagram));
  }
});

test('same method is required for targeted retest; insufficient evidence is explicit', () => {
  const catalog = assessmentCatalog();
  const method = catalog.methods.find(m => m.id === 'linked-ratio');
  assert.ok(method);
  const paper = buildAssessment({ ...options, chapters: [5], purpose: 'retest', methodIds: [method.id], count: 3 }, emptyRoom());
  assert.equal(paper.items.length, 1);
  assert.equal(paper.items[0].methodId, method.id);
  assert.ok(paper.warnings.some(w => w.includes('不足')));
  assert.throws(() => buildAssessment({ ...options, purpose: 'retest' }, emptyRoom()), /选择.*方法/);
  assert.throws(() => buildAssessment({ ...options, chapters: [7], methodIds: [method.id] }, emptyRoom()), /章节/);
  assert.throws(() => buildAssessment({ ...options, chapters: [9] }, emptyRoom()), /章节/);
  assert.throws(() => buildAssessment({ ...options, count: 0 }, emptyRoom()), /题量/);
});

test('reserved, discussed and answered questions are avoided without declaring unseen', () => {
  const room = emptyRoom();
  const first = buildAssessment({ ...options, chapters: [5], count: 4 }, room);
  room.assessments.push(first);
  const second = buildAssessment({ ...options, chapters: [5], count: 4 }, room);
  assert.ok(!second.items.some(q => first.items.some(old => old.id === q.id)));
  const linked = { ...options, chapters: [5], methodIds: ['linked-ratio'], count: 1 };
  const displayed = { ...emptyRoom(), exposureHistory: { '02-p2': { steps: 0, hint: false } } };
  assert.throws(() => buildAssessment(linked, displayed), /没有可用题/);
  assert.ok(buildAssessment({ ...linked, reuse: 'allow' }, displayed).items[0].exposure.classroomRecorded);
  room.progress['02-p2'] = { status: 'discussed' };
  assert.throws(() => buildAssessment(linked, room), /没有可用题/);
  const reused = buildAssessment({ ...linked, reuse: 'allow' }, room);
  assert.equal(reused.items[0].exposure.classroomRecorded, true);
  assert.equal(reused.items[0].exposure.outsideClassroom, 'unknown');
  assert.equal(reused.items[0].exposure.reasons.includes('已有课堂观察记录'), true);
  assert.ok(reused.warnings.some(w => w.includes('重复')));
});

test('saved snapshot keeps old tags, prompt, assets and rubric after catalog changes', () => {
  const first = buildAssessment(options, emptyRoom());
  const original = JSON.stringify(first);
  const catalog = assessmentCatalog();
  catalog.methods[0].title = '外部改动';
  buildAssessment({ ...options, chapters: [7], count: 3 }, { ...emptyRoom(), assessments: [first] });
  assert.equal(JSON.stringify(first), original);
  assert.ok(first.bankVersion && first.rulesVersion && first.rubric && first.createdAt);
  assert.equal(first.masteryConclusion, '尚无学习者作答，不判断掌握');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'momo-bank-version-'));
  try {
    fs.copyFileSync(new URL('../assessment.mjs', import.meta.url), path.join(temp, 'assessment.mjs'));
    const changed = JSON.parse(fs.readFileSync(new URL('../assessment-bank.json', import.meta.url), 'utf8'));
    changed.version = 'future-bank';
    changed.items.forEach(q => { q.prompt = '新版本题干'; q.methodTitle = '新版本方法'; q.answer = '新答案'; });
    changed.chapters.push({ id: 9, title: '未来章节隔离样例' });
    fs.writeFileSync(path.join(temp, 'assessment-bank.json'), JSON.stringify(changed));
    fs.writeFileSync(path.join(temp, 'old-paper.json'), original);
    const rendered = execFileSync(process.execPath, ['--input-type=module', '-e',
      'import fs from "node:fs"; import {assessmentCatalog,renderStudentPaper} from "./assessment.mjs"; if(assessmentCatalog().bankVersion!=="future-bank")throw Error("reload failed"); if(!assessmentCatalog().chapters.some(c=>c.id===9))throw Error("chapter catalog failed"); process.stdout.write(renderStudentPaper(JSON.parse(fs.readFileSync("old-paper.json","utf8"))));'], { cwd: temp, encoding: 'utf8' });
    assert.equal(rendered, renderStudentPaper(first));
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});

test('room API permissions, idempotency, exports and restart persistence', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'momo-assessment-'));
  let server = createApp({ dataDir });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await new Promise(resolve => server.close(resolve)); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const api = async (route, method = 'GET', data, key) => {
    const res = await fetch(`${base}/api${route}`, { method, headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, ...(data ? { body: JSON.stringify(data) } : {}) });
    return { status: res.status, data: await res.json() };
  };
  const { data: created } = await api('/rooms', 'POST', { title: '动态组卷隔离验证' });
  const { code, key } = created;
  const { data: joined } = await api(`/rooms/${code}/join`, 'POST', { name: '验证学习者' });
  const route = `/rooms/${code}/assessments`;
  assert.equal((await api(route, 'GET')).status, 401);
  assert.equal((await api(route, 'GET', undefined, joined.key)).status, 403);
  assert.equal((await api(route, 'POST', { ...options, requestId: 'no' }, joined.key)).status, 403);
  const input = { ...options, requestId: 'repeat-safe' };
  const first = await api(route, 'POST', input, key);
  assert.equal(first.status, 201);
  const duplicate = await api(route, 'POST', input, key);
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.data.id, first.data.id);
  assert.equal((await api(route, 'POST', { ...input, count: 3 }, key)).status, 409);
  const next = await api(route, 'POST', { ...options, chapters: [5], count: 2, requestId: 'next' }, key);
  assert.equal(next.status, 201);
  assert.ok(!next.data.items.some(q => first.data.items.some(old => old.id === q.id)));
  const student = await fetch(`${base}/api${route}/${first.data.id}/student`, { headers: { Authorization: `Bearer ${key}` } });
  assert.equal(student.status, 200);
  const html = await student.text();
  assert.ok(html.includes(first.data.id));
  assert.ok(!html.includes('参考答案') && !html.includes('methodEvidence'));
  assert.equal((await api(`${route}/${first.data.id}`, 'GET', undefined, joined.key)).status, 403);
  const learnerState = await api(`/rooms/${code}`, 'GET', undefined, joined.key);
  assert.equal(learnerState.data.assessments, undefined);
  const saved = JSON.stringify(first.data);
  await new Promise(resolve => server.close(resolve));
  server = createApp({ dataDir });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  assert.equal(JSON.stringify((await api(`${route}/${first.data.id}`, 'GET', undefined, key)).data), saved);
  assert.equal((await api(route, 'GET', undefined, key)).data.papers.length, 2);
  const exported = await api(`/rooms/${code}/export`, 'GET', undefined, key);
  assert.equal(exported.data.assessments.length, 2);
  assert.ok(!JSON.stringify(exported.data).includes(key));
});
