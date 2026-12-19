import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.mjs';
import { content } from '../flow-domain.mjs';
import { createFlow } from '../flow-http.mjs';
import { profileStore } from '../flow-store.mjs';
import { gameLevels } from '../public/game/levels.js';
import { taughtProfile } from './teaching-fixture.mjs';

async function setup(context) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'momo-learn-http-'));
  const store = profileStore(dataDir);
  const server = createApp({ dataDir });
  context.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/flow/profiles`;
  async function request(route, key, method, input, status) {
    const response = await fetch(url + route, {
      method,
      headers: { 'Content-Type': 'application/json', ...(key && { Authorization: `Bearer ${key}` }) },
      body: JSON.stringify(input),
    });
    const data = await response.json();
    assert.equal(response.status, status, `${method} ${route} ${data.error || response.status}`);
    return data;
  }
  async function create(name) {
    const { id, key, profile } = await request('', null, 'POST', { name }, 201);
    assert.deepEqual(profile.bankPolicy, { paperOff: [], classroomOff: [] });
    const api = (route, token = key, method = 'GET', input, status = 200) =>
      request(`/${id}${route}`, token, method, input, status);
    const { learnerKey } = await api('/learner-key', key, 'POST', {});
    assert.ok(learnerKey && learnerKey !== key);
    return { id, key, learnerKey, api };
  }
  return { store, create, dataDir, terms: async () => (await fetch(url.replace('/profiles', '/terms'))).json() };
}

test('教学入口与学习地图返回相同的跨册主线，路线外章节完整保留', async (context) => {
  const { create, terms } = await setup(context);
  const { api } = await create('同一条路线');
  const index = await terms();
  const map = await api('/learn');
  const route = new Map();
  for (const method of map.methods) {
    if (!method.inTeachingRoute) continue;
    route.set(`${method.term}:${method.chapter}`, {
      term: method.term, chapter: method.chapter, title: method.chapterTitle,
    });
  }
  assert.deepEqual([...route.values()], index.route);
  assert.deepEqual(new Set(map.methods.map(method => method.term)), new Set(index.terms.map(term => term.id)));
  assert.ok(map.methods.some(method => !method.inTeachingRoute));
});

test('学习入口只授权当前档案的学习操作，密钥不进入档案视图或导出', async (context) => {
  const { store, create } = await setup(context);
  const { id, key, learnerKey, api } = await create('甲');
  const other = await create('乙');
  assert.notEqual(learnerKey, other.learnerKey);
  const original = store.read(id);
  assert.ok(!JSON.stringify(original).includes(learnerKey));
  assert.deepEqual(await api('/learner-key', key, 'POST', {}), { learnerKey });
  await api('/learner-key', key, 'GET', undefined, 405);
  for (const [method, route] of [
    ['GET', ''], ['DELETE', ''], ['GET', '?sinceRevision=1'], ['GET', '/export'],
    ['POST', '/learner-key'], ['PATCH', '/taught'], ['POST', '/exposures'], ['POST', '/papers'],
    ['GET', '/papers/F-0000000000000001/student'], ['PATCH', '/results/F-0000000000000001'],
    ['GET', '/strategy'], ['GET', '/templates'], ['POST', '/preview'], ['POST', '/import'],
    ['GET', '/bank/catalog'], ['GET', '/bank/question?id=test'], ['GET', '/bank/state'], ['POST', '/bank/state'],
  ]) {
    await api(route, learnerKey, method, ['POST', 'PATCH'].includes(method) ? {} : undefined, 401);
  }
  for (const invalid of [null, other.key, other.learnerKey]) {
    await api('/learn', invalid, 'GET', undefined, 401);
    await api('/learn', invalid, 'POST', {}, 401);
    await api('/learner-key', invalid, 'POST', {}, 401);
  }
  for (const route of ['', '/export']) {
    const result = JSON.stringify(await api(route));
    assert.ok(!result.includes(key) && !result.includes(learnerKey));
  }
  assert.deepEqual(store.read(id), original);
});

const questions = (map) => map.methods.flatMap((method) => method.questions);

test('只讲圆与扇形，不手动开题也能从地图进入全部 25 个方法', async (context) => {
  const { store, create } = await setup(context);
  const { id, learnerKey, api } = await create('圆与扇形');
  const book = content.terms['6b'];
  const chapter = { ...book, methods: book.methods.filter(method => method.chapter === 6) };
  store.save({ ...store.read(id), ...taughtProfile({ '6b': chapter }) });
  const map = await api('/learn', learnerKey);
  const { levels, chapters } = gameLevels(map);
  const circle = chapters.find(item => item.key === '6b-6');
  assert.deepEqual([circle.title, circle.methodCount, circle.openMethods], ['圆与扇形', 25, 25]);
  assert.ok(levels.every(level => level.open === (level.chapterKey === circle.key)));
  assert.equal(questions(map).length, 51);
  const first = levels.filter(level => level.pos >= 315 && level.pos <= 321);
  assert.deepEqual(first.map(level => level.total), [2, 2, 2, 2, 2, 2, 2]);
  assert.deepEqual(first[0].questions.map(q => q.id), ['BX-circumference-2', 'S6-review-6b-circumference']);
  const opened = await api('/learn', learnerKey, 'POST', {
    id: first[0].questions[0].id, action: 'open', revision: map.revision,
  });
  assert.equal(opened.question.id, 'BX-circumference-2');
  assert.ok(opened.question.prompt.trim());
});

test('六册都已讲时默认覆盖全部家庭练习，撤回先修后跨册题不能再打开', async (context) => {
  const { store, create } = await setup(context);
  const { id, key, learnerKey, api } = await create('六册练习');
  store.save({ ...store.read(id), ...taughtProfile(content.terms) });
  const map = await api('/learn', learnerKey);
  const { questions: catalog } = await api('/bank/catalog');
  const expected = catalog.filter(q => q.role === 'practice' && q.allowed.family);
  const visible = new Set(questions(map).map(q => q.id));
  assert.equal(visible.size, questions(map).length);
  assert.equal(visible.size, expected.length);
  for (const question of expected) assert.ok(visible.has(question.id), question.id);
  let revision = map.revision;
  for (const term of ['6a', '6b', '7a', '7b', '8a', '8b']) {
    const method = map.methods.find(item => item.term === term && item.questions.length);
    assert.ok(method, `${term} 应有可探索的方法`);
    const questionId = method.questions[0].id;
    const opened = await api('/learn', learnerKey, 'POST', { id: questionId, action: 'open', revision });
    assert.equal(opened.question.id, questionId);
    assert.ok(opened.question.prompt.trim());
    revision = opened.map.revision;
  }
  const crossTerm = '7a-enhanced-pdf6-q4';
  assert.ok(visible.has(crossTerm));
  await api('/taught', key, 'PATCH', {
    year: '2026', term: '6a', methodId: '2-01', taught: false, revision,
  });
  const narrowed = await api('/learn', learnerKey);
  assert.ok(narrowed.methods.find(method => method.term === '6a' && method.id === '2-10').taught);
  assert.ok(!questions(narrowed).some(q => q.id === crossTerm));
  await api('/learn', learnerKey, 'POST', { id: crossTerm, action: 'open', revision: narrowed.revision }, 409);
});

test('学习进度和接触记录一起保存，过期写入不覆盖突破，不影响考试成绩', async (context) => {
  const { store, create } = await setup(context);
  const { id, key, learnerKey, api } = await create('练习');
  const original = store.read(id);
  delete original.bankPolicy;
  store.save({ ...original, ...taughtProfile(content.terms) });
  assert.deepEqual((await api('')).bankPolicy, { paperOff: [], classroomOff: [] });
  assert.equal(store.read(id).bankPolicy, undefined);
  const initial = await api('/learn', learnerKey);
  assert.deepEqual(initial, await api('/learn'));
  assert.deepEqual(Object.keys(initial).sort(), ['lastId', 'medals', 'methods', 'name', 'revision']);
  assert.deepEqual(initial.medals, []);
  const questionId = questions(initial)[0].id;
  const act = (action, revision, token = learnerKey, status = 200) =>
    api('/learn', token, 'POST', { id: questionId, action, revision }, status);
  const opened = await act('open', initial.revision);
  assert.equal(opened.question.id, questionId);
  assert.equal(opened.map.lastId, questionId);
  assert.ok(store.read(id).exposures.length);
  const left = await act('leave', opened.map.revision, key);
  assert.equal(questions(left.map).find((item) => item.id === questionId).status, 'retry');
  const learned = await act('learn', left.map.revision);
  assert.equal(learned.breakthrough, true);
  const saved = store.read(id);
  assert.ok(saved.learning);
  assert.deepEqual(saved.results, original.results);
  await act('leave', left.map.revision, learnerKey, 409);
  assert.deepEqual(store.read(id), saved);
  assert.deepEqual(await api('/learn', learnerKey), learned.map);
});

test('学习请求读完正文后才读取档案，不覆盖上传过程中教师保存的修改', async (context) => {
  const { store, create, dataDir } = await setup(context);
  const { id, key, learnerKey, api } = await create('并发');
  store.save({ ...store.read(id), ...taughtProfile(content.terms) });
  const map = await api('/learn', learnerKey);
  const questionId = questions(map)[0].id;
  let teacherUpdate;
  const flow = createFlow({
    dataDir,
    body: async () => {
      teacherUpdate = await api('/taught', key, 'PATCH', {
        year: '2026', term: '6a', methodId: '1-01', taught: false, revision: map.revision,
      });
      return { action: 'open', id: questionId, revision: map.revision };
    },
    json: () => assert.fail('过期写入应返回版本冲突'),
  });
  const request = { method: 'POST', headers: { authorization: `Bearer ${learnerKey}` } };
  const url = new URL(`/api/flow/profiles/${id}/learn`, 'http://localhost');
  await assert.rejects(flow(request, {}, url), { status: 409 });
  assert.deepEqual(await api(''), teacherUpdate);
});

test('教师题库详情、目录及家庭开关按档案隔离，修改后地图立即更新', async (context) => {
  const { store, create } = await setup(context);
  const first = await create('甲');
  const second = await create('乙');
  for (const { id } of [first, second]) store.save({ ...store.read(id), ...taughtProfile(content.terms) });
  const map = () => first.api('/learn', first.learnerKey);
  const { id } = questions(await map())[0];
  const catalog = await first.api('/bank/catalog');
  assert.ok(catalog.questions.some((item) => item.id === id));
  assert.equal((await first.api(`/bank/question?id=${encodeURIComponent(id)}`)).id, id);
  const { revision } = await first.api('/bank/state');
  const command = { revision, ids: [id], patch: { family: false }, reason: '合成档案范围测试' };
  const saved = await first.api('/bank/state', first.key, 'POST', command);
  assert.equal(saved.items[id].family, false);
  await first.api('/bank/state', first.key, 'POST', command, 409);
  assert.ok(!questions(await map()).some((question) => question.id === id));
  assert.ok(questions(await second.api('/learn', second.learnerKey)).some((question) => question.id === id));
});
