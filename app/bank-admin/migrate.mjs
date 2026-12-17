import {
  closeSync, constants, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync,
  realpathSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from './catalog.mjs';
import { createStore, migrateLegacyDraft } from './store.mjs';

const usage = '用法：node app/bank-admin/migrate.mjs --from 旧版草稿副本 --to 新文件';
const stat = path => lstatSync(path, { throwIfNoEntry: false });
const original = join(homedir(), '.momo-math', 'bank-admin', 'draft.json');

function readCopy(source) {
  const info = stat(source);
  if (!info?.isFile() || info.nlink !== 1) throw new Error('请指定独立的旧版普通文件副本');
  if (source === original || realpathSync(source) === original || stat(source + '.lock')) {
    throw new Error('请先停写并复制旧草稿，再从独立副本迁移');
  }
  const descriptor = openSync(source, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(descriptor));
  } finally {
    closeSync(descriptor);
  }
}

export function migrate({ from, to, catalog }) {
  if (!from?.trim() || !to?.trim()) throw new Error(usage);
  const source = resolve(from);
  const target = resolve(to);
  const pending = target + '.lock';
  if (target === original || target.endsWith('.lock')) throw new Error('请指定独立的新草稿路径');
  if (stat(target) || stat(pending)) throw new Error('目标或其锁文件已存在，请指定新路径');
  const content = readCopy(source);
  let legacy;
  try {
    legacy = JSON.parse(content);
  } catch {
    throw new Error('旧草稿不是有效 JSON，请核对副本或恢复备份');
  }
  if (legacy?.format !== 'momo-bank-admin-v1') throw new Error('仅支持旧版 v1 草稿副本');
  catalog ??= loadCatalog();
  const draft = migrateLegacyDraft({ draft: legacy, catalog });
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  const descriptor = openSync(pending, 'wx', 0o600);
  try {
    try {
      writeFileSync(descriptor, JSON.stringify(draft));
      fsyncSync(descriptor);
    } finally {
      closeSync(descriptor);
    }
    const state = createStore({ file: pending, catalog }).read();
    linkSync(pending, target);
    return state;
  } finally {
    unlinkSync(pending);
  }
}

const entry = process.argv[1];
if (entry && stat(entry) && realpathSync(entry) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 4 || args[0] !== '--from' || args[2] !== '--to') throw new Error(usage);
    const { items, revision } = migrate({ from: args[1], to: args[3] });
    console.log('迁移完成：%d 题，草稿版本 %d，目标 %s', Object.keys(items).length, revision, resolve(args[3]));
  } catch (error) {
    console.error('迁移失败：%s', error.message);
    process.exitCode = 1;
  }
}
