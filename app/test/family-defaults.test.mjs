import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createStore } from '../bank-admin/store.mjs';
import { channelPolicy, profileBank } from '../integrated-bank.mjs';

const profile = { id: 'FLOW-1111111111111111' };
const undo = revision => ({ revision, undo: true, reason: '撤销上一批' });
const edit = (revision, ids, patch) => ({ revision, ids, patch, reason: '调整练习范围' });

function fixture(context) {
  const dir = mkdtempSync(join(tmpdir(), 'momo-family-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'bank', profile.id + '.json');
  const bank = profileBank(dir, profile);
  const { questions } = bank.catalog;
  const later = questions.filter(q => q.allowed.family && q.allowed.paper && !q.phase).map(q => q.id);
  const current = questions.find(q => q.allowed.family && q.phase).id;
  function restart() {
    const copy = mkdtempSync(join(dir, 'restart-'));
    cpSync(join(dir, 'bank'), join(copy, 'bank'), { recursive: true });
    return profileBank(copy, profile);
  }
  // Reproduce the original two hidden v2 batches, including an interrupted initialization.
  function previous(count = 2) {
    const store = createStore({ file, catalog: bank.catalog });
    for (const [revision, key] of ['paper', 'classroom'].slice(0, count).entries()) {
      const ids = questions.filter(q => q.allowed[key] &&
        (key === 'paper' || q.role !== 'practice' || !q.phase)).map(q => q.id);
      store.apply({ revision, ids, patch: { [key]: true }, reason: '沿用原规则' });
    }
    return store;
  }
  return { dir, file, bank, questions, later, current, restart, previous, bytes: () => readFileSync(file, 'utf8') };
}

test('六册家庭默认开放全部准入练习，课堂、出卷各自按原准入，首次无效操作不创建档案', context => {
  const { bank, questions, later, file } = fixture(context);
  const { items, revision, history } = bank.read();
  assert.equal(revision, 0);
  assert.deepEqual(history, []);
  const family = questions.filter(q => items[q.id].family);
  assert.equal(family.length, 3434);
  assert.equal(new Set(family.map(q => q.term)).size, 6);
  for (const { id, role, eligible, allowed } of questions) {
    assert.equal(items[id].family, role === 'practice' && eligible && allowed.family, id);
    assert.equal(items[id].classroom, allowed.classroom, id);
    assert.equal(items[id].paper, allowed.paper, id);
  }
  const blocked = questions.find(q => !q.allowed.family).id;
  assert.equal(bank.apply(edit(0, [later[0]], { family: true })).revision, 0);
  assert.throws(() => bank.apply(edit(0, [blocked], { family: true })), { status: 400 });
  assert.throws(() => bank.apply(undo(0)), { status: 409 });
  assert.equal(existsSync(file), false);
});

test('新档首次关闭非阶段题可持久化，跨档隔离，撤销恢复默认且不能撤销内部批次', context => {
  const { dir, bank, later: [id], restart, bytes } = fixture(context);
  const saved = bank.apply(edit(0, [id], { family: false }));
  assert.equal(saved.revision, 1);
  assert.equal(saved.items[id].family, false);
  assert.equal(JSON.parse(bytes()).familyDefaultsAt, 2);
  assert.equal(profileBank(dir, { id: 'FLOW-2222222222222222' }).read().items[id].family, true);
  const copy = restart();
  assert.deepEqual(copy.read(), saved);
  assert.throws(() => copy.apply(edit(0, [id], { family: true })), { status: 409 });
  assert.equal(copy.apply(undo(1)).items[id].family, true);
  assert.throws(() => copy.apply(undo(2)), { status: 409 });
});

test('旧档保留跨阶段批量关闭、先开后关、备注和已撤销操作，升级后仍可逐批撤销', context => {
  const { bank, current, later: [a, b, c, d, e, f], previous, restart, bytes } = fixture(context);
  const old = previous();
  assert.equal(Object.values(old.read().items).filter(item => item.family).length, 258);
  old.apply(edit(2, [a], { family: true }));
  old.apply(edit(3, [a, b, current], { family: false }));
  old.apply(edit(4, [c], { family: false, review: true, note: '保留关闭' }));
  old.apply(edit(5, [d], { note: '只改备注' }));
  old.apply(edit(6, [e], { paper: false, classroom: false }));
  old.apply(edit(7, [f], { family: true }));
  old.apply(edit(8, [f], { family: false }));
  old.apply(undo(9));
  const before = old.apply(undo(10));
  const original = bytes();
  assert.equal(JSON.parse(original).format, 'momo-bank-admin-v2');
  const upgraded = bank.read();
  assert.equal(upgraded.revision, 9);
  assert.deepEqual(upgraded.history, before.history.slice(0, 9).map(entry => ({ ...entry, revision: entry.revision - 2 })));
  for (const id of [a, b, c, current]) assert.deepEqual(upgraded.items[id], before.items[id]);
  for (const id of [d, e, f]) assert.deepEqual(upgraded.items[id], { ...before.items[id], family: true });
  assert.deepEqual(channelPolicy(bank), { paperOff: [e], classroomOff: [e] });
  assert.equal(bank.apply(edit(9, [d], { family: true })).revision, 9);
  assert.throws(() => bank.apply(edit(9, [d], { family: 1 })), { status: 400 });
  assert.throws(() => bank.apply(undo(8)), { status: 409 });
  assert.equal(bytes(), original);
  const closed = bank.apply(edit(9, [e], { family: false }));
  const saved = JSON.parse(bytes());
  assert.equal(saved.format, 'momo-bank-profile-v3');
  assert.equal(saved.familyDefaultsAt, before.revision);
  assert.deepEqual(saved.history.slice(0, before.revision), JSON.parse(original).history);
  const copy = restart();
  assert.deepEqual(copy.read(), closed);
  assert.deepEqual(copy.apply(undo(10)).items, upgraded.items);
  assert.equal(copy.apply(undo(11)).items[e].family, true);
  assert.deepEqual(channelPolicy(copy), { paperOff: [], classroomOff: [] });
  assert.equal(copy.apply(undo(12)).items[d].family, true);
  assert.equal(copy.apply(undo(13)).items[c].family, true);
  const restored = copy.apply(undo(14));
  for (const id of [a, b, current]) assert.equal(restored.items[id].family, true);
  assert.equal(copy.apply(undo(15)).items[a].family, true);
  assert.throws(() => copy.apply(undo(16)), { status: 409 });
});

test('旧档初始化中断时只在有效编辑后写入，拒绝历史或默认值切换点被篡改的档案', context => {
  const { bank, file, later: [id], previous, bytes } = fixture(context);
  previous(1);
  const original = bytes();
  writeFileSync(file, original.replace('沿用原规则', '篡改'));
  assert.throws(() => bank.read(), { status: 409 });
  writeFileSync(file, original);
  assert.equal(bank.read().items[id].classroom, true);
  assert.equal(bank.apply(edit(0, [id], { family: true })).revision, 0);
  assert.throws(() => bank.apply(undo(0)), { status: 409 });
  assert.equal(bytes(), original);
  bank.apply(edit(0, [id], { note: '首次实际修改' }));
  bank.apply(edit(1, [id], { review: true }));
  const saved = JSON.parse(bytes());
  for (const familyDefaultsAt of [0, -1, '2', 3, saved.revision]) {
    const changed = JSON.stringify({ ...saved, familyDefaultsAt });
    writeFileSync(file, changed);
    assert.throws(() => bank.read(), { status: 409 });
    assert.throws(() => bank.apply(undo(2)), { status: 409 });
    assert.equal(bytes(), changed);
  }
});
