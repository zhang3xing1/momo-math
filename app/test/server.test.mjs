import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.mjs';
import { questions, groups } from '../curriculum.mjs';

test('classroom permissions, releases, learner evidence and persistence', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'momo-test-'));
  let server = createApp({ dataDir });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await new Promise(resolve => server.close(resolve)); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const api = async (route, method = 'GET', data, key) => {
    const r = await fetch(`${base}/api${route}`, { method, headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, ...(data !== undefined ? { body: JSON.stringify(data) } : {}) });
    return { status: r.status, data: await r.json() };
  };
  const created = await api('/rooms', 'POST', { title: 'isolated fixture' }); assert.equal(created.status, 201);
  const { code, key: teacher } = created.data;
  assert.ok(created.data.state.question.guide.answer);
  const join = await api(`/rooms/${code}/join`, 'POST', { name: '测试学习者' }); const learner = join.data.key;
  assert.equal(join.status, 201);
  assert.equal(join.data.state.question.guide, undefined);
  assert.equal(join.data.state.question.answer, null);
  assert.deepEqual(join.data.state.question.steps, []);
  assert.equal((await api(`/rooms/${code}`, 'PATCH', { revealed: 2 }, learner)).status, 403);
  assert.equal((await api(`/rooms/${code}`, 'GET')).status, 401);
  assert.equal((await api('/rooms/AAAAAA/join', 'POST', { name: 'x' })).status, 404);
  assert.equal((await api(`/rooms/${code}/responses`, 'POST', { text: ' ', feeling: 'independent', questionId: '01-a', requestId: 'blank' }, learner)).status, 400);
  await api(`/rooms/${code}`, 'PATCH', { revealed: 1, hintVisible: true, board: '先说比较关系' }, teacher);
  const shown = (await api(`/rooms/${code}`, 'GET', undefined, learner)).data;
  assert.equal(shown.question.steps.length, 1); assert.equal(shown.question.answer, null); assert.ok(shown.question.hint);
  const response = { text: '比是12∶15，比值4/5', feeling: 'with-hint', questionId: '01-a', requestId: 'same-submit' };
  assert.equal((await api(`/rooms/${code}/responses`, 'POST', response, learner)).status, 201);
  await api(`/rooms/${code}/responses`, 'POST', response, learner);
  const teacherState = (await api(`/rooms/${code}`, 'GET', undefined, teacher)).data;
  assert.equal(teacherState.responses.length, 1); assert.deepEqual(teacherState.responses[0].support, { mode: 'teach', hint: true, steps: 1, roomMaxSteps: 1, roomHadHint: true });
  const other = await api(`/rooms/${code}/join`, 'POST', { name: '另一位' });
  assert.equal(other.data.state.responses.length, 0);
  await Promise.all(Array.from({ length: 8 }, (_, i) => api(`/rooms/${code}/responses`, 'POST', { ...response, requestId: `parallel-${i}` }, learner)));
  assert.equal((await api(`/rooms/${code}`, 'GET', undefined, teacher)).data.responses.length, 9);
  await api(`/rooms/${code}`, 'PATCH', { mode: 'practice' }, teacher);
  const retried = await api(`/rooms/${code}/responses`, 'POST', { ...response, requestId: 'after-collapse' }, learner);
  assert.deepEqual(retried.data.responses.at(-1).support, { mode: 'practice', hint: false, steps: 0, roomMaxSteps: 1, roomHadHint: true });
  assert.equal(retried.data.board, '');
  await api(`/rooms/${code}`, 'PATCH', { questionId: '01-p' }, teacher);
  const switched = (await api(`/rooms/${code}`, 'GET', undefined, learner)).data;
  assert.equal(switched.mode, 'practice'); assert.equal(switched.question.answer, null); assert.deepEqual(switched.question.steps, []); assert.equal(switched.board, '');
  assert.equal((await api(`/rooms/${code}/responses`, 'POST', { ...response, requestId: 'stale' }, learner)).status, 409);
  const replay = await api(`/rooms/${code}/responses`, 'POST', response, learner);
  assert.equal(replay.status, 200); assert.equal(replay.data.revision, switched.revision);
  assert.equal((await api(`/rooms/${code}/responses`, 'POST', { ...response, questionId: '01-p' }, learner)).status, 409);
  await api(`/rooms/${code}`, 'PATCH', { questionId: '01-a' }, teacher);
  for (const change of [{ text: '修改后的答案' }, { feeling: 'independent' }]) {
    assert.equal((await api(`/rooms/${code}/responses`, 'POST', { ...response, ...change }, learner)).status, 409);
  }
  await api(`/rooms/${code}`, 'PATCH', { questionId: '01-p' }, teacher);
  assert.equal((await api(`/rooms/${code}`, 'PATCH', { expectedQuestionId: '01-a', board: 'stale board' }, teacher)).status, 409);
  await new Promise(resolve => server.close(resolve));
  server = createApp({ dataDir }); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await api(`/rooms/${code}`, 'GET', undefined, teacher)).data.responses.length, 10);
  const exportData = (await api(`/rooms/${code}/export`, 'GET', undefined, teacher)).data;
  assert.equal(exportData.teacherKey, undefined); assert.equal(JSON.stringify(exportData).includes(learner), false);
  assert.equal((await api(`/rooms/${code}`, 'DELETE', undefined, learner)).status, 403);
  assert.equal((await api(`/rooms/${code}`, 'DELETE', undefined, teacher)).status, 200);
});

test('curriculum covers every group and holds no broken source mappings', () => {
  assert.equal(groups.length, 12); assert.equal(new Set(questions.map(q => q.id)).size, questions.length);
  for (const g of groups) assert.ok(questions.some(q => q.groupId === g.id));
  for (const q of questions) {
    assert.ok(q.steps.length && q.answer && q.prompt && q.purpose);
    assert.ok(fs.existsSync(path.resolve('public', q.source.image.slice(1))), q.source.image);
  }
});
