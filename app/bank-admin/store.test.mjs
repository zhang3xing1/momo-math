import assert from 'node:assert/strict';
import fs, {
  existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadCatalog } from './catalog.mjs';
import { createStore } from './store.mjs';

const on = { family: true, classroom: true, review: false, note: '' };
const off = { ...on, family: false, classroom: false };
const edit = { revision: 0, ids: ['current'], patch: { family: false }, reason: '仅在课堂讲解' };
const undo = revision => ({ revision, undo: true, reason: '恢复上一批' });

function fixture(context) {
  const directory = mkdtempSync(join(tmpdir(), 'bank-admin-store-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'draft.json');
  const catalog = {
    version: 'v1', methods: [{ id: '10-07', title: '方法' }],
    questions: [
      { id: 'current', methodId: '10-07', phase: true, eligible: true },
      { id: 'later', methodId: '10-07', chapter: '11', phase: false, eligible: true },
      { id: 'blocked', methodId: '10-07', phase: true, eligible: false, verified: false },
    ],
  };
  const restart = () => createStore({ file, catalog });
  return { file, catalog, restart, store: restart(), contents: () => readFileSync(file, 'utf8') };
}

test('defaults require both phase and eligibility, and channels persist independently', context => {
  const { store, file, restart, catalog } = fixture(context);
  const original = structuredClone(catalog);
  const initial = store.read();
  assert.deepEqual(initial, { revision: 0, items: { current: on, later: off, blocked: off }, history: [] });
  initial.items.blocked.family = true;
  assert.equal(store.read().items.blocked.family, false);
  assert.equal(existsSync(file), false);
  const first = store.apply(edit);
  assert.deepEqual(first.items.current, { ...on, family: false });
  assert.equal(statSync(file).mode & 0o077, 0);
  const second = restart().apply({ ...edit, revision: 1, ids: ['later'], patch: { classroom: true } });
  assert.deepEqual(second.items.later, { ...off, classroom: true });
  assert.deepEqual(second.items.current, first.items.current);
  assert.deepEqual(store.read(), second);
  assert.deepEqual(catalog, original);
});

test('overlapping batches undo in reverse order across restarts, with complete audit records', context => {
  const { store, restart, contents } = fixture(context);
  const initial = store.read();
  const ids = ['current', 'later', 'blocked'];
  const patch = { review: true, note: '核对图形\n再确认', family: false, classroom: false };
  const first = store.apply({ revision: 0, ids, patch, reason: '  复核图形  ' });
  for (const id of ids) assert.deepEqual(first.items[id], patch);
  const second = store.apply({ ...edit, revision: 1, patch: { family: true, note: '', review: false } });
  assert.deepEqual(second.items.current, { ...off, family: true });
  const third = restart().apply(undo(2));
  assert.deepEqual(third.items, first.items);
  assert.deepEqual(third.history.map(entry => entry.undoable), [false, false, true]);
  const final = restart().apply(undo(3));
  assert.deepEqual(final.items, initial.items);
  assert.equal(final.revision, 4);
  assert.deepEqual(final.history.map(entry => entry.revision), [4, 3, 2, 1]);
  assert.ok(final.history.every(entry => !entry.undoable && new Date(entry.at).toISOString() === entry.at));
  assert.deepEqual(final.history.at(-1), {
    revision: 1, at: first.history[0].at, ids, reason: '复核图形', undoable: false,
  });
  const { history } = JSON.parse(contents());
  assert.deepEqual(history[0].before, initial.items);
  assert.deepEqual(history[0].after, first.items);
  assert.deepEqual(history[3].before, first.items);
  assert.deepEqual(history[3].after, initial.items);
  assert.equal(history[3].undoOf, 1);
  assert.throws(() => store.apply(undo(4)), { status: 409 });
  assert.deepEqual(restart().read(), final);
});

test('a single invalid or ineligible target rejects the entire batch', context => {
  const { store, contents } = fixture(context);
  const first = store.apply(edit);
  const before = contents();
  for (const ids of [['current', 'blocked'], ['later', 'unknown'], ['current', 'current'], [], ['constructor']]) {
    for (const channel of ['family', 'classroom']) {
      const patch = { [channel]: true, review: true, note: '不应记录' };
      assert.throws(() => store.apply({ ...edit, revision: 1, ids, patch }), { status: 400 });
    }
  }
  assert.equal(contents(), before);
  assert.deepEqual(store.apply({ ...edit, revision: 1 }), first);
  assert.equal(contents(), before);
});

test('rejects malformed edits, raw status overrides and ambiguous undo commands', context => {
  const { store, file } = fixture(context);
  for (const patch of [null, [], {}, { family: 1 }, { classroom: 'true' }, { review: null }, { note: false },
    { verified: true }, { eligible: true }, { publicationStatus: 'published' }, { enabled: true },
    { review: true, currentPhaseEnabled: true }, JSON.parse('{"__proto__":true}')]) {
    assert.throws(() => store.apply({ ...edit, patch }), { status: 400 });
  }
  for (const command of [null, [], {}, { ...edit, ids: 'current' }, { ...edit, revision: '0' },
    { ...edit, reason: ' \n ' }, { ...edit, verified: true }, { ...edit, undo: true }, { ...undo(0), reason: '' }]) {
    assert.throws(() => store.apply(command), { status: 400 });
  }
  assert.equal(existsSync(file), false);
  assert.equal(existsSync(`${file}.lock`), false);
});

test('stale edits and undo cannot overwrite another instance, or recreate a removed draft', context => {
  const { store, restart, file } = fixture(context);
  const other = restart();
  assert.equal(other.read().revision, 0);
  const first = store.apply(edit);
  assert.throws(() => other.apply(edit), { status: 409 });
  assert.throws(() => other.apply(undo(0)), { status: 409 });
  assert.deepEqual(other.read(), first);
  unlinkSync(file);
  assert.throws(() => other.apply(edit), { status: 409 });
  assert.equal(existsSync(file), false);
});

test('catalog changes block reads and writes, but reordering does not', context => {
  const { store, file, catalog, contents, restart } = fixture(context);
  const first = store.apply(edit);
  const before = contents();
  catalog.questions.reverse();
  assert.deepEqual(restart().read(), first);
  for (const mutate of [
    copy => { copy.version = 'v2'; }, copy => { copy.questions.pop(); },
    copy => { copy.questions[0].eligible = true; }, copy => { copy.questions[0].phase = false; },
    copy => { copy.questions[0].methodId = '10-08'; },
  ]) {
    const copy = structuredClone(catalog);
    mutate(copy);
    const changed = createStore({ file, catalog: copy });
    assert.throws(() => changed.read(), { status: 409 });
    assert.throws(() => changed.apply(undo(1)), { status: 409 });
  }
  catalog.questions.push(catalog.questions[0]);
  assert.throws(restart, { status: 409 });
  assert.equal(contents(), before);
});

test('unrelated files, corruption and inconsistent rollback data are never replaced', context => {
  const { store, file, contents, restart } = fixture(context);
  store.apply(edit);
  const inconsistent = JSON.parse(contents());
  inconsistent.history[0].before.current.family = false;
  const altered = JSON.parse(contents());
  altered.items.blocked.classroom = true;
  for (const data of ['{', '{"questions":[]}', JSON.stringify(inconsistent), JSON.stringify(altered)]) {
    writeFileSync(file, data);
    assert.throws(() => restart().read(), { status: 409 });
    assert.throws(() => store.apply(undo(1)), { status: 409 });
    assert.equal(contents(), data);
  }
});

test('a busy writer or symlink leaves the original file untouched', context => {
  const { store, file, contents, catalog } = fixture(context);
  store.apply(edit);
  const previous = contents();
  writeFileSync(`${file}.lock`, 'pending');
  assert.throws(() => store.apply(undo(1)), { status: 409 });
  assert.equal(readFileSync(`${file}.lock`, 'utf8'), 'pending');
  const link = `${file}.link`;
  symlinkSync(file, link);
  assert.throws(() => createStore({ file: link, catalog }).apply(undo(1)), { status: 409 });
  assert.equal(contents(), previous);
  unlinkSync(`${file}.lock`);
  assert.equal(store.apply(undo(1)).revision, 2);
});

test('a failed atomic replacement preserves the previous revision and permits retry', context => {
  const { store, file, restart, contents } = fixture(context);
  const first = store.apply(edit);
  const previous = contents();
  const rename = context.mock.method(fs, 'renameSync', (pending, destination) => {
    assert.equal(destination, file);
    assert.equal(JSON.parse(readFileSync(pending, 'utf8')).revision, 2);
    throw Object.assign(new Error('模拟替换失败'), { code: 'EIO' });
  });
  try {
    syncBuiltinESMExports();
    assert.throws(() => store.apply(undo(1)), { code: 'EIO' });
  } finally {
    rename.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(contents(), previous);
  assert.equal(existsSync(`${file}.lock`), false);
  assert.deepEqual(restart().read(), first);
  assert.deepEqual(store.apply(undo(1)).items.current, on);
});

function channelCatalog() {
  const allowed = { family: true, classroom: true, paper: true };
  const current = { id: 'current', term: '6a', methodId: 'same', role: 'practice', eligible: true, phase: true, allowed };
  return { version: 'full', questions: [
    current,
    { ...current, id: 'later', phase: false },
    { ...current, id: 'limited', allowed: { ...allowed, classroom: false } },
    { ...current, id: 'teach', term: '7b', role: 'teach', allowed: { ...allowed, family: false, paper: false } },
    { ...current, id: 'diagnostic', term: '8a', role: 'diagnostic', allowed: { ...allowed, family: false, classroom: false } },
    { ...current, id: 'blocked', eligible: false },
  ] };
}

test('三渠道逐题校验，复核与备注不受准入限制，混合批次失败时不写入', context => {
  const { file } = fixture(context);
  const catalog = channelCatalog();
  const store = createStore({ file, catalog });
  const initial = store.read();
  const closed = { ...off, paper: false };
  assert.deepEqual(initial.items, {
    current: { ...on, paper: false }, later: closed, limited: { ...closed, family: true },
    teach: closed, diagnostic: closed, blocked: closed,
  });
  for (const question of catalog.questions) {
    for (const channel of ['family', 'classroom', 'paper']) {
      if (question.eligible && question.allowed[channel]) continue;
      const patch = { [channel]: true, review: true };
      assert.throws(() => store.apply({ ...edit, ids: ['current', question.id], patch }), { status: 400 });
    }
  }
  assert.throws(() => store.apply({ ...edit, patch: { paper: 1 } }), { status: 400 });
  assert.equal(existsSync(file), false);
  const batch = store.apply({ ...edit, ids: ['teach', 'blocked'], patch: { review: true, note: '核对', paper: false } });
  const second = store.apply({ ...edit, revision: 1, ids: ['teach', 'later'], patch: { classroom: true } });
  assert.deepEqual(second.items.teach, { ...batch.items.teach, classroom: true });
  assert.deepEqual(second.items.later, { ...closed, classroom: true });
  const command = { ...edit, revision: 2, ids: ['diagnostic', 'current'], patch: { paper: true } };
  const third = store.apply(command);
  assert.deepEqual(third.items.diagnostic, { ...closed, paper: true });
  assert.deepEqual(third.items.current, { ...on, paper: true });
  command.patch.paper = false;
  command.ids.pop();
  third.history[0].ids.pop();
  third.items.current.paper = false;
  const other = createStore({ file, catalog });
  assert.deepEqual(store.read(), other.read());
  assert.deepEqual(other.apply(undo(3)).items, second.items);
  assert.throws(() => store.apply(undo(3)), { status: 409 });
  assert.deepEqual(store.apply(undo(4)).items, batch.items);
  assert.deepEqual(other.apply(undo(5)).items, initial.items);
});

test('新版拒绝渠道、角色、册码变化，以及损坏的历史记录', context => {
  const { file, contents } = fixture(context);
  const catalog = channelCatalog();
  const store = createStore({ file, catalog });
  store.apply(edit);
  const saved = contents();
  for (const mutate of [
    row => { row.allowed.paper = false; }, row => { row.role = 'teach'; }, row => { row.term = '8a'; },
  ]) {
    const copy = structuredClone(catalog);
    mutate(copy.questions[0]);
    const changed = createStore({ file, catalog: copy });
    assert.throws(() => changed.read(), { status: 409 });
    assert.throws(() => changed.apply(undo(1)), { status: 409 });
  }
  assert.equal(contents(), saved);
  const corrupted = JSON.parse(saved);
  corrupted.history[0].patch = { paper: true };
  writeFileSync(file, JSON.stringify(corrupted));
  assert.throws(() => store.apply(undo(1)), { status: 409 });
  assert.equal(contents(), JSON.stringify(corrupted));
  for (const allowed of [undefined, null, { paper: true }]) {
    catalog.questions[0].allowed = allowed;
    assert.throws(() => createStore({ file, catalog }), { status: 409 });
  }
});

test('直接读取旧版 267 题副本仅在首次合法写入升级，保留多次编辑与撤销关系', context => {
  const { file, contents } = fixture(context);
  const catalog = loadCatalog();
  const route = new Set(catalog.methods.filter(method => method.term === '7a' && method.chapter === 10
    && method.defaultInRoute).map(method => method.id));
  const questions = catalog.questions.filter(row => row.term === '7a' && row.role === 'practice' && route.has(row.methodId))
    .map(({ id, eligible, phase, methodId }) => ({ id, eligible, phase: eligible && phase, methodId }));
  assert.equal(questions.length, 267);
  const old = createStore({ file, catalog: { version: catalog.version, questions } });
  const current = questions.find(row => row.phase).id;
  const later = questions.find(row => row.eligible && !row.phase).id;
  const first = old.apply({ ...edit, ids: [current], patch: { classroom: false, review: true, note: '旧备注' } });
  old.apply({ ...edit, revision: 1, ids: [current], patch: { note: '第二次' } });
  old.apply(undo(2));
  const previous = old.apply({ ...edit, revision: 3, ids: [later], patch: { family: true } });
  const bytes = contents();
  const changed = catalog.questions.find(row => row.id === later);
  changed.allowed.classroom = false;
  assert.throws(() => createStore({ file, catalog }).apply(undo(4)), { status: 409 });
  changed.allowed.classroom = true;
  const restart = () => createStore({ file, catalog });
  const store = restart();
  const full = store.read();
  assert.deepEqual(full.history, previous.history);
  assert.deepEqual(full.items[current], { ...first.items[current], paper: false });
  assert.deepEqual(full.items[later], { ...previous.items[later], paper: false });
  assert.throws(() => store.apply(undo(3)), { status: 409 });
  assert.throws(() => store.apply({ ...edit, revision: 4, ids: [current], patch: { paper: 1 } }), { status: 400 });
  assert.equal(contents(), bytes);
  assert.deepEqual(store.apply({ ...edit, revision: 4, ids: [later], patch: { family: true } }), full);
  assert.equal(JSON.parse(contents()).format, 'momo-bank-admin-v2');
  assert.deepEqual(restart().read(), full);
  assert.deepEqual(restart().apply(undo(4)).items[later], { ...off, paper: false });
  const defaults = createStore({ file: file + '.empty', catalog }).read();
  assert.deepEqual(restart().apply(undo(5)).items, defaults.items);
});

test('万题批量历史只持久化每批一份备注，重启后可连续撤销，不读取题图', context => {
  const { file, contents } = fixture(context);
  const [row] = channelCatalog().questions;
  const ids = Array.from({ length: 10030 }, (_, index) => `question-${index}`);
  const questions = ids.map(id => ({ ...row, id, get diagram() { assert.fail('读取了题图'); } }));
  const restart = () => createStore({ file, catalog: { version: 'full', questions } });
  const store = restart();
  const initial = store.read();
  const note = '核对题图'.repeat(100);
  for (let revision = 0; revision < 4; revision++) {
    store.apply({ ...edit, revision, ids, patch: { note: note + revision, review: true } });
  }
  assert.equal(contents().split(note).length, 5);
  const other = restart();
  for (let revision = 4; revision < 7; revision++) {
    assert.equal(other.apply(undo(revision)).items[ids.at(-1)].note, note + (6 - revision));
  }
  assert.deepEqual(other.apply(undo(7)).items, initial.items);
  assert.deepEqual(store.read(), other.read());
});
