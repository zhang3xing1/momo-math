import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from './catalog.mjs';
import { migrate } from './migrate.mjs';
import { createStore } from './store.mjs';

function fixture(context) {
  const dir = mkdtempSync(join(tmpdir(), 'bank-admin-migration-'));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  return { from: join(dir, 'copy.json'), to: join(dir, 'new.json') };
}

function legacy(catalog) {
  const route = new Set(catalog.methods.filter(method => method.term === '7a' && method.chapter === 10
    && method.defaultInRoute).map(method => method.id));
  const rows = catalog.questions.filter(row => row.term === '7a' && row.role === 'practice' && route.has(row.methodId));
  assert.equal(rows.length, 267);
  const items = Object.fromEntries(rows.map(({ id, eligible, phase }) => {
    const enabled = eligible && phase;
    return [id, { family: enabled, classroom: enabled, review: false, note: '' }];
  }));
  const ids = rows.filter(row => items[row.id].family).slice(0, 2).map(row => row.id);
  const patch = { family: false, review: true, note: '核对来源' };
  const before = Object.fromEntries(ids.map(id => [id, items[id]]));
  const after = Object.fromEntries(ids.map(id => [id, { ...items[id], ...patch }]));
  return {
    format: 'momo-bank-admin-v1', catalogVersion: catalog.version,
    scopeHash: '04a3e61015b4236bffc52f02f06af0cc0f68d21ea5ea687bd9ec497be73adbb9',
    revision: 1, items: { ...items, ...after }, history: [{
      revision: 1, at: '2026-12-01T09:00:00.000Z', ids, reason: '仅课堂', undoable: true, patch, before, after,
    }],
  };
}

test('显式命令从只读 v1 副本迁移，旧记录可撤销，六册新增题按默认值初始化', context => {
  const { from, to } = fixture(context);
  const catalog = loadCatalog();
  const saved = legacy(catalog);
  const bytes = JSON.stringify(saved);
  writeFileSync(from, bytes);
  chmodSync(from, 0o400);
  const command = fileURLToPath(new URL('./migrate.mjs', import.meta.url));
  const result = spawnSync(process.execPath, [command, '--from', from, '--to', to], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(readFileSync(to, 'utf8')).format, 'momo-bank-admin-v2');
  assert.equal(statSync(to).mode & 0o077, 0);
  assert.equal(existsSync(to + '.lock'), false);
  const defaults = createStore({ file: to + '.empty', catalog }).read();
  const store = createStore({ file: to, catalog });
  const state = store.read();
  assert.equal(state.revision, 1);
  assert.equal(state.history[0].reason, saved.history[0].reason);
  assert.equal(state.history[0].at, saved.history[0].at);
  assert.equal(Object.keys(state.items).length, 10030);
  for (const [id, item] of Object.entries(defaults.items)) {
    assert.deepEqual(state.items[id], saved.items[id] ? { ...saved.items[id], paper: false } : item, id);
  }
  const undone = store.apply({ revision: 1, undo: true, reason: '复查旧记录' });
  assert.deepEqual(undone.items, defaults.items);
  assert.equal(readFileSync(from, 'utf8'), bytes);
});

test('版本、范围、历史、内容异常时不生成目标，不损坏源文件', context => {
  const paths = fixture(context);
  const catalog = loadCatalog();
  const saved = legacy(catalog);
  for (const bytes of ['{', JSON.stringify({ ...saved, format: 'momo-bank-admin-v2' }),
    JSON.stringify({ ...saved, catalogVersion: 'other' }),
    JSON.stringify({ ...saved, scopeHash: 'other' }), JSON.stringify({ ...saved, history: [] }),
    JSON.stringify({ ...saved, items: {} })]) {
    writeFileSync(paths.from, bytes);
    assert.throws(() => migrate({ ...paths, catalog }));
    assert.equal(readFileSync(paths.from, 'utf8'), bytes);
    assert.equal(existsSync(paths.to), false);
    assert.equal(existsSync(paths.to + '.lock'), false);
  }
});

test('拒绝同路径、已有目标、符号链接和其他进程的锁', context => {
  const { from, to } = fixture(context);
  writeFileSync(from, '原件');
  assert.throws(() => migrate({ from, to: from }), /已存在/);
  writeFileSync(to, '保留');
  assert.throws(() => migrate({ from, to }), /已存在/);
  const link = to + '.link';
  symlinkSync(from, link);
  assert.throws(() => migrate({ from, to: link }), /已存在/);
  assert.throws(() => migrate({ from: link, to: to + '.other' }), /普通文件/);
  writeFileSync(to + '.busy.lock', '写入中');
  assert.throws(() => migrate({ from, to: to + '.busy' }), /已存在/);
  assert.equal(readFileSync(to + '.busy.lock', 'utf8'), '写入中');
  writeFileSync(from + '.lock', '源正在写入');
  assert.throws(() => migrate({ from, to: to + '.other' }), /停写/);
  assert.equal(readFileSync(from + '.lock', 'utf8'), '源正在写入');
  assert.equal(readFileSync(to, 'utf8'), '保留');
  assert.equal(readFileSync(from, 'utf8'), '原件');
});
