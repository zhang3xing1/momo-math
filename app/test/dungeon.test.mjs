import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createApp } from '../server.mjs';
import { profileStore } from '../flow-store.mjs';

async function setup(t) {
  const dataDir = mkdtempSync(join(tmpdir(), 'momo-topic-'));
  const store = profileStore(dataDir);
  let server, origin;
  async function restart() {
    if (server) await new Promise(resolve => server.close(resolve));
    server = createApp({ dataDir });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
  }
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(dataDir, { recursive: true, force: true });
  });
  await restart();
  const profiles = '/api/flow/profiles';
  async function request(path, token, body, expected = 200, method = body ? 'POST' : 'GET') {
    const response = await fetch(origin + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
      body: body && JSON.stringify(body),
    });
    assert.equal(response.status, expected, path + ' ' + body?.action);
    const result = await response.json();
    if (expected >= 400) assert.deepEqual(Object.keys(result), ['error']);
    return result;
  }
  async function create(name) {
    const { id, key } = await request(profiles, null, { name }, 201);
    const base = profiles + '/' + id;
    const { learnerKey } = await request(base + '/learner-key', key, {});
    const access = token => (body, expected, path = '/dungeon', method) => request(base + path, token, body, expected, method);
    return { id, key, learnerKey, access, teacher: access(key), learner: access(learnerKey), read: () => store.read(id) };
  }
  return { create, restart, request, store };
}

const active = { action: 'enable', enabled: true };
const assign = { action: 'assign', number: 3 };
const open = { action: 'open', id: '3-14' };
const prepare = { action: 'prepare', id: '3-17' };
const present = { action: 'present', id: '3-17' };
const map = api => api(undefined, 200, '/learn');
const task = (snapshot, id) => snapshot.dungeon.stages.flatMap(stage => stage.tasks).find(q => q.id === id);

test('一元一次方程只按档案开放，备课和旧档案只读，学员不能改开关或查看备课', async t => {
  const { create, request, store } = await setup(t);
  const a = await create('甲');
  const b = await create('乙');
  const old = a.read();
  delete old.bankPolicy;
  store.save(old);
  assert.equal(old.dungeon, undefined);
  assert.deepEqual(await a.learner(), { revision: 1, dungeon: null });
  assert.ok(!Object.hasOwn(await map(a.learner), 'dungeon'));
  const catalog = await a.teacher();
  assert.equal(catalog.dungeon.enabled, false);
  assert.equal(catalog.dungeon.stages.length, 12);
  assert.equal(new Set(catalog.dungeon.stages.flatMap(s => s.tasks.map(q => q.id))).size, 36);
  assert.ok(catalog.dungeon.stages.every(s => s.guide && s.goal && s.tasks.length === 3));
  assert.ok(!JSON.stringify(catalog).includes('data:image/'));
  const preview = await a.teacher({ ...prepare, revision: 1 });
  assert.equal(preview.revision, 1);
  assert.ok(preview.question.first && preview.question.trap);
  assert.match(preview.question.pic, /^data:image\/png;base64,/);
  assert.match(preview.question.answer, /^data:image\/webp;base64,/);
  assert.deepEqual(preview.dungeon, catalog.dungeon);
  const projected = await a.teacher({ ...present, revision: 1 });
  assert.deepEqual(Object.keys(projected.question).sort(), ['id', 'pic', 'title']);
  assert.equal(projected.question.pic, preview.question.pic);
  assert.equal(projected.revision, 1);
  await request('/dungeon/pack.json', null, null, 404);
  await request('/dungeon/images/3-17.webp', null, null, 404);
  for (const token of [null, b.key, b.learnerKey]) {
    await a.access(token)(undefined, 401);
    await a.access(token)({ ...active, revision: 1 }, 401);
  }
  for (const input of [active, prepare, present, assign, open]) await a.learner({ ...input, revision: 1 }, 403);
  assert.deepEqual(a.read(), old);
  await a.teacher({ ...assign, revision: 1 });
  assert.deepEqual(await a.learner(), { revision: 2, dungeon: null });
  await a.teacher({ ...active, revision: 2 });
  const { dungeon, revision } = await a.learner();
  assert.equal(dungeon.assigned, 3);
  assert.equal(dungeon.enabled, true);
  assert.equal(revision, 3);
  assert.equal(dungeon.lastId, null);
  assert.deepEqual((await map(a.learner)).dungeon, dungeon);
  for (const stage of dungeon.stages) {
    assert.ok(!Object.hasOwn(stage, 'guide') && !Object.hasOwn(stage, 'goal'));
    for (const q of stage.tasks) assert.deepEqual(Object.keys(q).sort(), ['help', 'id', 'opened', 'status', 'title']);
  }
  for (const input of [active, prepare, present, assign]) await a.learner({ ...input, revision }, 403);
  assert.deepEqual(await b.learner(), { revision: 1, dungeon: null });
  assert.deepEqual(a.read().taught, {});
  assert.equal(a.read().bankPolicy, undefined);
});

test('副本按需讲解、插旗重练、跨设备续题，收回后不可读取题目，再开放保留进度', async t => {
  const { create, restart } = await setup(t);
  const { learner, teacher, read } = await create('练习');
  const original = read();
  let { revision } = await teacher({ ...active, revision: 1 });
  async function act(action, id = open.id) {
    const next = await learner({ action, id, revision });
    assert.equal(next.revision, revision + 1);
    revision = next.revision;
    return next;
  }
  const standalone = await act('example', '3-17');
  assert.equal(standalone.dungeon.lastId, null);
  assert.equal(task(standalone, '3-17').opened, true);
  const entered = await act('open');
  assert.deepEqual(Object.keys(entered.question).sort(), ['id', 'pic', 'title']);
  assert.deepEqual(task(entered, open.id).help, []);
  const hint = await act('hint');
  assert.ok(hint.hint && !hint.question);
  await act('hint');
  const example = await act('example');
  assert.equal(example.question.id, '3-17');
  assert.deepEqual(Object.keys(example.question).sort(), ['answer', 'check', 'id', 'note', 'pic', 'title']);
  const answer = await act('answer');
  assert.equal(answer.question.id, open.id);
  assert.ok(answer.question.check && answer.question.answer);
  assert.deepEqual(task(answer, open.id).help, ['看过提示', '看过例题', '核对过答案']);
  await act('learn');
  await act('open', '3-15');
  const flagged = await act('leave', '3-15');
  assert.equal(flagged.dungeon.lastId, '3-15');
  assert.equal(task(flagged, '3-15').status, 'retry');
  await restart();
  assert.deepEqual(await learner(), flagged);
  assert.deepEqual((await map(learner)).dungeon, flagged.dungeon);
  const closed = await teacher({ action: 'enable', enabled: false, revision });
  for (const action of ['open', 'hint', 'example', 'answer', 'learn', 'leave']) {
    await learner({ action, revision, id: '3-15' }, 403);
  }
  assert.deepEqual(await learner(), { revision: closed.revision, dungeon: null });
  assert.ok(!Object.hasOwn(await map(learner), 'dungeon'));
  const reopened = await teacher({ ...active, revision: closed.revision });
  assert.deepEqual((await learner()).dungeon, flagged.dungeon);
  revision = reopened.revision;
  await act('open', '3-15');
  await act('learn', '3-15');
  const repeated = await act('learn', '3-15');
  const completed = repeated.dungeon.stages.filter(s => s.tasks.slice(1).every(q => q.status === 'learned'));
  assert.deepEqual(completed.map(s => s.number), [3]);
  const { dungeon, revision: savedRevision, ...existing } = read();
  assert.equal(dungeon.lastId, '3-15');
  assert.equal(savedRevision, revision);
  assert.deepEqual({ ...existing, revision: 1 }, original);
  assert.equal(task(await teacher(), '3-15').status, 'learned');
});

test('过期写入与非法题号不会覆盖记录，主线写入保留副本，主线已讲不自动开放副本', async t => {
  const { create } = await setup(t);
  const { learner, teacher, read } = await create('并发');
  await teacher({ year: '2026', term: '6a', methodId: '1-01', taught: true, revision: 1 }, 200, '/taught', 'PATCH');
  assert.equal((await learner()).dungeon, null);
  await teacher({ ...active, revision: 2 });
  const original = read();
  const { revision } = original;
  const practice = { ...open, revision };
  await teacher({ ...assign, revision: 1 }, 409);
  await learner({ ...open, revision: 1 }, 409);
  await learner({ ...practice, action: 'answer' }, 409);
  await learner({ ...practice, id: '3-17' }, 400);
  await learner({ ...practice, id: 'U007-19' }, 404);
  await learner({ ...practice, status: 'learned' }, 400);
  await teacher({ ...active, enabled: 'yes', revision }, 400);
  await teacher({ ...assign, number: 13, revision }, 400);
  assert.deepEqual(read(), original);
  const assigned = await teacher({ ...assign, revision });
  const main = await learner({ action: 'open', id: 'U007-19', revision: assigned.revision }, 200, '/learn');
  assert.equal(main.map.dungeon.assigned, 3);
  assert.ok(!main.map.dungeon.stages[0].guide);
  await learner({ ...open, revision: assigned.revision }, 409);
  await learner({ ...open, revision: main.map.revision });
  const unassigned = await teacher({ ...assign, number: null, revision: main.map.revision + 1 });
  assert.equal(unassigned.dungeon.assigned, null);
  const fresh = await map(learner);
  assert.equal(fresh.lastId, 'U007-19');
  assert.equal(fresh.dungeon.lastId, open.id);
  assert.deepEqual(fresh.methods, main.map.methods);
  assert.deepEqual(fresh.medals, main.map.medals);
});
