import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parentPort, Worker, workerData } from 'node:worker_threads';
import { gameLevels } from '../public/game/levels.js';
import { learningPanel } from '../public/teacher-learning.js';

if (workerData === 'learning-server') {
  const { createApp } = await import('../server.mjs');
  const server = createApp();
  server.listen(0, '127.0.0.1', () => parentPort.postMessage(server.address().port));
} else {
  test('原服务全流程：家庭范围、续玩与突破、重启后教师概览、成绩和出卷避重', run);
  test('章节勋章随作答持久化，缩小范围和复习不发奖，重启或扩充练习后不重发', checkMedals);
}

async function harness(context) {
  const dataDir = await mkdtemp(join(tmpdir(), 'momo-learning-'));
  let worker, origin;
  context.after(async () => {
    await worker?.terminate();
    await rm(dataDir, { recursive: true, force: true });
  });
  async function restart() {
    await worker?.terminate();
    worker = new Worker(new URL(import.meta.url), {
      workerData: 'learning-server', env: { ...process.env, DATA_DIR: dataDir },
    });
    const [port] = await once(worker, 'message', { signal: AbortSignal.timeout(30000) });
    origin = `http://127.0.0.1:${port}`;
  }
  async function request(path, key, method = 'GET', body, expected = 200) {
    const response = await fetch(`${origin}/api/flow/profiles${path}`, {
      method, signal: AbortSignal.timeout(30000),
      headers: {
        Origin: origin, 'Content-Type': 'application/json',
        ...(key && { Authorization: `Bearer ${key}` }),
      },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, expected, `${method} ${path} HTTP ${response.status} ${data.error || ''}`);
    if (!response.ok) {
      assert.deepEqual(Object.keys(data), ['error']);
      assert.ok(data.error);
    }
    return data;
  }
  async function create(name) {
    const { id, key } = await request('', null, 'POST', { name }, 201);
    const access = token => (suffix = '', ...args) => request(`/${id}${suffix}`, token, ...args);
    const teacher = access(key);
    const { learnerKey } = await teacher('/learner-key', 'POST', {});
    assert.ok(typeof learnerKey === 'string' && learnerKey && learnerKey !== key);
    return { teacher, learner: access(learnerKey), access, key, learnerKey };
  }
  await restart();
  return { create, restart };
}

const term = '6a', year = '2026', methodId = '1-01', id = 'U007-19';
const otherQuestions = ['S6-6a-enhanced-6-1', 'S6-6a-enhanced-7-16', 'S6-6a-enhanced-10-1', 'S6-6a-enhanced-10-4'];
const strategy = `/strategy?term=${term}&year=${year}`;
const quota = (chapter, method) => ({
  year, purpose: 'check', maxLevel: 4, repeatPolicy: 'new-only', order: 'easy',
  quotaRows: [{ term, chapterIds: [chapter], methodIds: [method], version: 'enhanced', count: 1, taughtOnly: true }],
});
const options = quota(1, methodId);
const command = (map, action) => ({ id, action, revision: map.revision });

async function teach(teacher, method) {
  const { revision } = await teacher();
  await teacher('/taught', 'PATCH', { term, year, methodId: method, taught: true, revision });
}

async function setFamily(teacher, family) {
  const { items, revision } = await teacher('/bank/state');
  assert.equal(items[id].family, !family);
  const saved = await teacher('/bank/state', 'POST', {
    revision, ids: [id], patch: { family }, reason: '家庭练习范围回归',
  });
  assert.equal(saved.revision, revision + 1);
  assert.deepEqual(saved.items[id], { ...items[id], family });
}

function checkMap(map, taught, status, breakthrough = false) {
  assert.ok(Number.isSafeInteger(map.revision));
  assert.deepEqual([...new Set(map.methods.map(row => row.term))].sort(), ['6a', '6b', '7a', '7b', '8a', '8b']);
  const method = map.methods.find(row => row.term === term && row.id === methodId);
  assert.equal(method.taught, taught);
  assert.equal(method.chapter, 1);
  assert.ok(method.title && method.chapterTitle);
  const expected = status ? [{ id, status, breakthrough }] : [];
  const others = taught ? otherQuestions.map(id => ({ id, status: 'new', breakthrough: false })) : [];
  assert.deepEqual(method.questions, [...expected, ...others]);
  assert.deepEqual(map.methods.flatMap(row => row.questions).filter(question => question.id === id), expected);
  assert.ok(map.methods.every(row => row.taught || row.questions.length === 0));
  for (const field of ['key', 'learnerKey', 'results', 'papers', 'exposures']) assert.ok(!Object.hasOwn(map, field));
}

async function checkUnavailable(learner, taught) {
  const map = await learner('/learn');
  checkMap(map, taught, null);
  for (const action of ['open', 'leave', 'learn']) {
    await learner('/learn', 'POST', command(map, action), 409);
  }
  assert.deepEqual(await learner('/learn'), map);
}

async function checkPermissions(first, second, paper, map) {
  const profile = await first.teacher();
  for (const token of [null, second.key, second.learnerKey]) {
    const foreign = first.access(token);
    await foreign('/learn', 'GET', undefined, 401);
    await foreign('/learn', 'POST', command(map, 'open'), 401);
    await foreign('/learner-key', 'POST', {}, 401);
  }
  const { revision } = await first.teacher('/bank/state');
  for (const [path, method, input] of [
    ['', 'GET'], ['/export', 'GET'], [strategy, 'GET'], ['/learner-key', 'POST', {}],
    ['/bank/catalog', 'GET'], [`/bank/question?id=${id}`, 'GET'], ['/bank/state', 'GET'],
    ['/bank/state', 'POST', { revision, ids: [id], patch: { family: false }, reason: '无管理权限' }],
    ['/taught', 'PATCH', { revision: profile.revision, term, year, methodId, taught: false }],
    ['/papers', 'POST', { ...options, requestId: 'teacher-only' }],
    [`/results/${paper.id}`, 'PATCH', { revision: 1, entries: { [paper.items[0].id]: { status: 'correct', evidence: '' } } }],
  ]) await first.learner(path, method, input, 401);
  assert.deepEqual(await first.teacher(), profile);
  assert.equal((await first.teacher('/bank/state')).revision, revision);
}

async function checkMedals(context) {
  const { create, restart } = await harness(context);
  const { teacher, learner, access } = await create('章节练习甲');
  const other = await create('章节练习乙');
  const start = await learner('/learn');
  assert.deepEqual(start.medals, []);
  await learner('/learn', 'POST', command(start, 'learn'), 409);
  await teach(teacher, methodId);
  await teach(teacher, '4-01');
  const paper = await teacher('/papers', 'POST', { ...quota(4, '4-01'), requestId: 'before-medal' }, 201);
  const entries = { [paper.items[0].id]: { status: 'wrong', evidence: '遗漏中点条件' } };
  await teacher(`/results/${paper.id}`, 'PATCH', { revision: 0, entries });
  const before = await teacher();
  const partial = await learner('/learn', 'POST', command(await learner('/learn'), 'learn'));
  assert.ok(!Object.hasOwn(partial, 'newMedal'));
  assert.deepEqual(partial.map.medals, []);

  const scope = async (ids, family) => {
    const { revision } = await teacher('/bank/state');
    await teacher('/bank/state', 'POST', { revision, ids, patch: { family }, reason: '章节勋章范围测试' });
    return learner('/learn');
  };
  const narrowed = await scope(otherQuestions, false);
  assert.deepEqual(narrowed.medals, []);
  const review = await learner('/learn', 'POST', command(narrowed, 'learn'));
  assert.ok(!Object.hasOwn(review, 'newMedal'));
  assert.deepEqual(review.map.medals, []);
  const [last, added] = otherQuestions;
  const reopened = await scope([last], true);
  const submit = { id: last, action: 'learn', revision: reopened.revision };
  await access(other.learnerKey)('/learn', 'POST', submit, 401);
  await learner('/learn', 'POST', { ...submit, newMedal: { term, chapter: 1 } }, 400);
  const earned = await learner('/learn', 'POST', submit);
  const medal = { term, chapter: 1, earnedAt: new Date(earned.newMedal.earnedAt).toISOString() };
  assert.deepEqual(earned.newMedal, medal);
  assert.deepEqual(earned.map.medals, [medal]);
  assert.equal(earned.question.id, last);
  assert.equal(earned.map.lastId, last);
  await learner('/learn', 'POST', submit, 409);

  await restart();
  assert.deepEqual(await learner('/learn'), earned.map);
  assert.deepEqual(await teacher('/learn'), earned.map);
  const saved = await teacher();
  assert.deepEqual(saved.learning.medals, [medal]);
  assert.equal(saved.learning.items[last].status, 'learned');
  assert.deepEqual(saved.papers, before.papers);
  assert.deepEqual(saved.results, before.results);
  assert.deepEqual((await other.learner('/learn')).medals, []);
  const expanded = await scope([added], true);
  assert.deepEqual(expanded.medals, [medal]);
  const completed = await learner('/learn', 'POST', { id: added, action: 'learn', revision: expanded.revision });
  assert.ok(!Object.hasOwn(completed, 'newMedal'));
  assert.deepEqual(completed.map.medals, [medal]);
  assert.deepEqual((await scope([id, last, added], false)).medals, [medal]);
}

async function run(context) {
  const { create, restart } = await harness(context);
  const first = await create('数轴练习甲');
  const second = await create('数轴练习乙');
  const { teacher, learner } = first;
  const detail = await teacher(`/bank/question?id=${id}`);
  const example = await teacher('/bank/question?id=U011-19');
  assert.equal(detail.term, term);
  assert.equal(detail.methodId, methodId);
  assert.ok(detail.allowed.family && detail.allowed.paper);

  await checkUnavailable(learner, false);
  await teach(teacher, methodId);
  checkMap(await learner('/learn'), true, 'new');
  await checkUnavailable(second.learner, false);
  await teach(second.teacher, methodId);
  const otherMap = await second.learner('/learn');
  checkMap(otherMap, true, 'new');
  await setFamily(teacher, false);
  await checkUnavailable(learner, true);
  assert.deepEqual((await teacher()).bankPolicy, { paperOff: [], classroomOff: [] });
  const whileHidden = await teacher('/preview', 'POST', options);
  assert.deepEqual(whileHidden.selected.map(row => row.id), [id]);
  assert.deepEqual(await second.learner('/learn'), otherMap);
  await setFamily(teacher, true);

  await teach(teacher, '4-01');
  const paper = await teacher('/papers', 'POST', { ...quota(4, '4-01'), requestId: 'graded' }, 201);
  const entries = { [paper.items[0].id]: { status: 'wrong', evidence: '遗漏中点条件' } };
  await teacher(`/results/${paper.id}`, 'PATCH', { revision: 0, entries });
  const before = await teacher();
  const report = await teacher(strategy);
  assert.equal(report.wrong, 1);
  assert.deepEqual(before.results[paper.id].entries, entries);
  const preview = await teacher('/preview', 'POST', options);
  assert.equal(preview.canGenerate, true);
  assert.equal(preview.available, 1);
  assert.deepEqual(preview.selected.map(row => row.id), [id]);
  const { sourceKey } = preview.selected[0];
  assert.ok(sourceKey);
  const start = await learner('/learn');
  assert.equal(start.name, '数轴练习甲');
  assert.equal(start.lastId, null);
  checkMap(start, true, 'new');
  await checkPermissions(first, second, paper, start);

  const act = (map, action) => learner('/learn', 'POST', command(map, action));
  const opened = await act(start, 'open');
  assert.equal(opened.breakthrough, false);
  assert.equal(opened.map.lastId, id);
  assert.ok(opened.map.revision > start.revision);
  checkMap(opened.map, true, 'new');
  const { question } = opened;
  assert.equal(question.id, id);
  for (const field of ['prompt', 'steps', 'answer', 'diagram']) {
    assert.deepEqual(question[field], detail[field]);
    assert.deepEqual(question.example[field], example[field]);
  }
  assert.ok(question.hint.trim() && question.steps.length);
  const contacts = profile => profile.exposures.filter(event => event.sourceKey === sourceKey);
  const initialContacts = contacts(await teacher());
  assert.equal(initialContacts.length, 1);
  assert.equal(initialContacts[0].question.id, id);
  await learner('/learn', 'POST', command(start, 'learn'), 409);
  const left = await act(opened.map, 'leave');
  assert.equal(left.breakthrough, false);
  checkMap(left.map, true, 'retry');
  const resumed = await learner('/learn');
  assert.deepEqual(resumed, left.map);
  assert.equal(resumed.lastId, id);
  const free = gameLevels(resumed);
  assert.equal(free.focusId, `${term}:${methodId}`);
  assert.equal(free.recommendedId, null);
  assert.equal(free.levels.find(level => level.id === free.focusId).retry, 1);
  assert.match(learningPanel(resumed), /再次探索 <b>1<\/b>/);
  const retry = await act(resumed, 'open');
  assert.equal(retry.breakthrough, false);
  assert.deepEqual(retry.question, question);
  checkMap(retry.map, true, 'retry');
  const learned = await act(retry.map, 'learn');
  assert.equal(learned.breakthrough, true);
  checkMap(learned.map, true, 'learned', true);

  await restart();
  const restored = await teacher('/learn');
  assert.deepEqual(restored, learned.map);
  const level = gameLevels(restored).levels.find(level => level.id === free.focusId);
  assert.deepEqual([level.learned, level.retry, level.total, level.phase], [1, 0, 5, 'progress']);
  const overview = learningPanel(restored);
  assert.match(overview, /再次探索后学会 <b>1<\/b>/);
  assert.match(overview, /再次探索 <b>0<\/b>/);
  assert.deepEqual(await learner('/learn'), learned.map);
  const after = await teacher();
  assert.deepEqual(after.results, before.results);
  assert.deepEqual(after.papers, before.papers);
  assert.deepEqual(await teacher(strategy), report);
  assert.deepEqual(contacts(after), initialContacts);
  const exhausted = await teacher('/preview', 'POST', options);
  assert.equal(exhausted.canGenerate, false);
  assert.equal(exhausted.available, 0);
  assert.deepEqual(exhausted.selected, []);
  await teacher('/papers', 'POST', { ...options, requestId: 'already-seen' }, 409);
  const review = await teacher('/preview', 'POST', { ...options, repeatPolicy: 'allow' });
  assert.equal(review.canGenerate, true);
  assert.deepEqual(review.selected.map(item => item.sourceKey), [sourceKey]);
  assert.deepEqual(await teacher(), after);

  assert.deepEqual(await second.learner('/learn'), otherMap);
  assert.deepEqual((await second.teacher()).exposures ?? [], []);
  const fresh = await second.teacher('/papers', 'POST', { ...options, requestId: 'still-new' }, 201);
  assert.deepEqual(fresh.items.map(item => item.sourceKey), [sourceKey]);
  const direct = await second.teacher('/learn', 'POST', command(await second.teacher('/learn'), 'learn'));
  assert.equal(direct.breakthrough, false);
  checkMap(direct.map, true, 'learned');
  assert.deepEqual(await learner('/learn'), learned.map);
}
