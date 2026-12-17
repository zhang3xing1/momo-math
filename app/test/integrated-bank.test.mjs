import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { profileBank, channelPolicy, serveBank } from '../integrated-bank.mjs';
import { profileStore } from '../flow-store.mjs';
import { createApp } from '../server.mjs';

function temporary(context) {
  const dir = mkdtempSync(join(tmpdir(), 'momo-bank-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const first = { id: 'FLOW-1111111111111111', key: 'first', revision: 1 };
const second = { id: 'FLOW-2222222222222222', key: 'second', revision: 1 };
const defaults = { paperOff: [], classroomOff: [] };

test('同一批次跨阶段关闭，重读磁盘、恢复和逐批撤销都只影响当前档案', context => {
  const dir = temporary(context);
  const bank = profileBank(dir, first);
  const other = profileBank(dir, second);
  assert.equal(bank.catalog, other.catalog);
  assert.equal(bank, profileBank(dir, first));
  const questions = bank.catalog.questions.filter(question => question.allowed.paper && question.allowed.classroom);
  const ids = [true, false].map(phase => questions.find(question => question.phase === phase).id);
  const blocked = bank.catalog.questions.find(question => !question.allowed.paper && !question.allowed.classroom).id;
  assert.deepEqual(channelPolicy(bank), defaults);
  assert.throws(() => bank.apply({ revision: 0, undo: true, reason: '无记录' }), { status: 409 });
  const changed = bank.apply({ revision: 0, ids: [...ids, blocked], patch: { note: '核对' }, reason: '仅备注' });
  assert.equal(changed.history.length, 1);
  assert.deepEqual(channelPolicy(bank), defaults);
  const closed = bank.apply({ revision: 1, ids, patch: { paper: false, classroom: false }, reason: '两渠道关闭' });
  assert.equal(closed.revision, 2);
  assert.equal(closed.items[ids[0]].family, changed.items[ids[0]].family);
  assert.deepEqual(channelPolicy(other), defaults);
  const copy = temporary(context);
  cpSync(dir, copy, { recursive: true });
  const restored = profileBank(copy, first);
  assert.deepEqual(channelPolicy(restored), { paperOff: ids, classroomOff: ids });
  restored.apply({ revision: 2, ids, patch: { classroom: true }, reason: '恢复课堂' });
  assert.deepEqual(channelPolicy(restored), { paperOff: ids, classroomOff: [] });
  restored.apply({ revision: 3, undo: true, reason: '撤销恢复' });
  assert.deepEqual(channelPolicy(restored), { paperOff: ids, classroomOff: ids });
  restored.apply({ revision: 4, undo: true, reason: '撤销关闭' });
  assert.deepEqual(channelPolicy(restored), defaults);
  restored.apply({ revision: 5, undo: true, reason: '撤销备注' });
  assert.throws(() => restored.apply({ revision: 6, undo: true, reason: '无记录' }), { status: 409 });
});

test('上传期间的档案更新保留，过期写入不覆盖策略，撤销同步回档案', async context => {
  const dataDir = temporary(context);
  const profiles = profileStore(dataDir);
  profiles.save(first);
  const save = body => serveBank({ req: { method: 'POST' }, action: 'state', profile: first, dataDir, body,
    json: (res, status, state) => state });
  const command = { revision: 0, ids: ['U007-19'], patch: { paper: false }, reason: '保留作讲解' };
  const saved = await save(async () => {
    profiles.save({ ...first, revision: 2, learning: { lastId: 'U007-19' } });
    return command;
  });
  assert.equal(saved.revision, 1);
  const current = profiles.read(first.id);
  assert.deepEqual(current.bankPolicy, { paperOff: command.ids, classroomOff: [] });
  assert.equal(current.revision, 3);
  assert.equal(current.learning.lastId, 'U007-19');
  await assert.rejects(save(async () => command), { status: 409 });
  assert.deepEqual(profiles.read(first.id), current);
  await save(async () => ({ revision: 1, undo: true, reason: '恢复' }));
  assert.deepEqual(profiles.read(first.id).bankPolicy, defaults);
});

test('同源页面只公开静态资源，索引不含解析和图像，题图按需读取', async context => {
  const dataDir = temporary(context);
  profileStore(dataDir).save(first);
  const server = createApp({ dataDir });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  for (const path of ['/bank?profile=' + first.id, '/bank/app.js', '/bank/style.css']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-security-policy'), /script-src 'self'; style-src 'self';/);
    if (path.includes('?')) assert.equal(response.url, origin + '/bank/?profile=' + first.id);
    await response.text();
  }
  assert.equal((await fetch(origin + '/bank/store.mjs')).status, 404);
  const api = origin + '/api/flow/profiles/' + first.id + '/bank/';
  const get = path => fetch(api + path, { headers: { Authorization: 'Bearer ' + first.key } });
  const catalog = await (await get('catalog')).json();
  assert.equal(catalog.terms.length, 6);
  assert.ok(catalog.questions.every(question => !('answer' in question || 'steps' in question || 'diagram' in question)));
  const row = catalog.questions.find(question => question.hasDiagram && question.eligible);
  const detail = await (await get('question?id=' + encodeURIComponent(row.id))).json();
  assert.match(detail.diagram, /^data:image/);
  assert.ok(detail.steps.length);
  assert.equal((await get('question?id=a&id=b')).status, 400);
  assert.equal((await get('question?id=missing')).status, 404);
});
