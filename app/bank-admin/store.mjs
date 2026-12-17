import { createHash } from 'node:crypto';
import {
  closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const legacyFormat = 'momo-bank-admin-v1';
const format = 'momo-bank-admin-v2';
const legacyHash = '04a3e61015b4236bffc52f02f06af0cc0f68d21ea5ea687bd9ec497be73adbb9';
const channels = ['family', 'classroom', 'paper'];
const fields = new Map([
  ['family', 'boolean'], ['classroom', 'boolean'], ['paper', 'boolean'], ['review', 'boolean'], ['note', 'string'],
]);
const changedScope = '题库版本或题目范围已变化，请保留原草稿并为新题库指定另一份草稿';
const invalid = '草稿文件格式或历史记录异常，请核对文件或恢复备份';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function catalogScope(catalog, legacy = false) {
  if (typeof catalog?.version !== 'string' || !catalog.version.trim() || !Array.isArray(catalog.questions)) {
    fail(409, '题库缺少版本或题目列表');
  }
  const questions = new Map();
  for (const question of catalog.questions) {
    const { id, eligible, phase, methodId, term, role, allowed } = question ?? {};
    if (typeof id !== 'string' || !id.trim() || questions.has(id) ||
        typeof eligible !== 'boolean' || typeof phase !== 'boolean') {
      fail(409, '请检查题库中的题号、准入和阶段信息');
    }
    if (legacy) {
      questions.set(id, { eligible, phase, methodId });
    } else {
      if (!record(allowed) || channels.some(channel => typeof allowed[channel] !== 'boolean')) {
        fail(409, `题目 ${id} 缺少渠道准入信息`);
      }
      const { family, classroom, paper } = allowed;
      questions.set(id, { eligible, phase, methodId, term, role, allowed: { family, classroom, paper } });
    }
  }
  const scope = [...questions.keys()].sort().map(id => [id, questions.get(id)]);
  return { questions, scopeHash: digest(scope), catalogVersion: catalog.version, legacy };
}

function legacyScope(scope, methods) {
  const questions = [];
  for (const [id, question] of scope.questions) {
    const { term, eligible, phase, methodId, role, allowed } = question;
    if (term !== '7a' || role !== 'practice' || !methods.has(methodId)) continue;
    if (allowed.family !== eligible || allowed.classroom !== eligible) fail(409, changedScope);
    questions.push({ id, eligible, phase: eligible && phase, methodId });
  }
  const previous = catalogScope({ version: scope.catalogVersion, questions }, true);
  if (methods.size !== 12 || questions.length !== 267 || previous.scopeHash !== legacyHash) fail(409, changedScope);
  return previous;
}

function initialDraft({ questions, legacy }) {
  const items = Object.fromEntries(Array.from(questions, ([id, { eligible, phase, allowed, role }]) => {
    const enabled = eligible && phase && (legacy || role === 'practice');
    const item = legacy ? { family: enabled, classroom: enabled } : {
      family: enabled && allowed.family, classroom: enabled && allowed.classroom, paper: false,
    };
    return [id, { ...item, review: false, note: '' }];
  }));
  return { revision: 0, items, history: [], stack: [] };
}

function validateEdit({ ids, patch }, { questions, legacy }) {
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) {
    fail(400, '请选择题目，题号不可重复');
  }
  if (!record(patch) || !Object.keys(patch).length || (legacy && Object.hasOwn(patch, 'paper')) ||
      Object.entries(patch).some(([key, value]) => fields.get(key) !== typeof value)) {
    fail(400, '仅可修改家庭、课堂、出卷、待复核开关和文字备注，请检查字段及类型');
  }
  const opening = channels.filter(channel => patch[channel] === true);
  for (const id of ids) {
    const question = questions.get(id);
    if (!question) fail(400, '所选题号不在当前题库中');
    if (opening.some(channel => !question.eligible || (!legacy && !question.allowed[channel]))) {
      fail(400, `题目 ${id} 未通过所选渠道的准入检查`);
    }
  }
}

function change(draft, scope, command, at) {
  if (!record(command) || !Number.isSafeInteger(command.revision) || command.revision < 0) {
    fail(400, '请提供有效的草稿版本');
  }
  if (command.revision !== draft.revision) fail(409, '草稿版本已变化，请刷新后重新核对');
  if (typeof command.reason !== 'string' || !command.reason.trim()) fail(400, '请填写操作原因');
  const undo = command.undo === true;
  const allowed = undo ? ['revision', 'reason', 'undo'] : ['revision', 'reason', 'ids', 'patch'];
  if (Object.keys(command).some(key => !allowed.includes(key))) fail(400, '操作包含不支持的字段');

  const target = undo && draft.stack.at(-1);
  if (undo && !target) fail(409, '没有可撤销的批次');
  if (!undo) validateEdit(command, scope);
  const ids = undo ? target.entry.ids : [...command.ids];
  const patch = undo ? null : { ...command.patch };
  const keys = Object.keys(patch ?? {});
  if (!undo && !ids.some(id => keys.some(key => draft.items[id][key] !== patch[key]))) return;
  const before = ids.map(id => draft.items[id]);
  const entry = {
    revision: draft.revision + 1, at, ids, reason: command.reason.trim(), undoable: !undo,
    ...(undo ? { undoOf: target.entry.revision } : { patch }),
  };
  if (undo) {
    target.entry.undoable = false;
    draft.stack.pop();
  } else {
    draft.stack.push({ entry, before });
  }
  for (const [index, id] of ids.entries()) {
    draft.items[id] = undo ? target.before[index] : { ...before[index], ...patch };
  }
  if (scope.legacy) {
    entry.before = Object.fromEntries(ids.map((id, index) => [id, before[index]]));
    entry.after = Object.fromEntries(ids.map(id => [id, draft.items[id]]));
  }
  draft.revision = entry.revision;
  draft.history.push(entry);
}

function state({ revision, items, history }) {
  const copy = { ...items };
  for (const id of Object.keys(copy)) copy[id] = { ...copy[id] };
  return {
    revision, items: copy,
    history: history.map(({ revision, at, ids, reason, undoable }) => ({
      revision, at, ids: [...ids], reason, undoable,
    })).reverse(),
  };
}

function snapshot({ revision, items, history }, { catalogVersion, scopeHash, legacy }) {
  if (legacy) return { format: legacyFormat, catalogVersion, scopeHash, revision, items, history };
  return { format, catalogVersion, scopeHash, revision, history, historyHash: digest(history) };
}

function replay(scope, history) {
  const draft = initialDraft(scope);
  try {
    for (const entry of history) {
      const operation = Object.hasOwn(entry, 'undoOf') ? { undo: true } : { ids: entry.ids, patch: entry.patch };
      const command = { revision: draft.revision, reason: entry.reason, ...operation };
      change(draft, scope, command, new Date(entry.at).toISOString());
    }
  } catch {
    fail(409, invalid);
  }
  return draft;
}

function restore(scope, saved) {
  if (saved?.format !== (scope.legacy ? legacyFormat : format) || !Array.isArray(saved.history)) fail(409, invalid);
  if (saved.catalogVersion !== scope.catalogVersion || saved.scopeHash !== scope.scopeHash) fail(409, changedScope);
  const draft = replay(scope, saved.history);
  if (!isDeepStrictEqual(saved, snapshot(draft, scope))) fail(409, invalid);
  return draft;
}

function routeMethods(catalog) {
  return new Set((catalog.methods ?? []).filter(method => method.term === '7a' && method.chapter === 10
    && method.defaultInRoute === true).map(method => method.id));
}

function upgrade(scope, methods, saved) {
  const previous = restore(legacyScope(scope, methods), saved);
  return replay(scope, previous.history);
}

export function migrateLegacyDraft({ draft, catalog }) {
  const scope = catalogScope(catalog);
  return snapshot(upgrade(scope, routeMethods(catalog), draft), scope);
}

export function createStore({ file, catalog }) {
  const path = resolve(file);
  const original = resolve(homedir(), '.momo-math', 'bank-admin', 'draft.json');
  if (path === original) fail(409, '请指定独立的草稿副本，保留旧版原件');
  const pending = `${path}.lock`;
  const legacy = !catalog?.terms && Array.isArray(catalog?.questions) && catalog.questions.every(question =>
    question && !Object.hasOwn(question, 'allowed') && !Object.hasOwn(question, 'term') &&
    (question.role === undefined || question.role === 'practice'));
  const scope = catalogScope(catalog, legacy);
  const methods = routeMethods(catalog);
  let lastRevision = 0;
  let cache;

  function load() {
    const info = lstatSync(path, { throwIfNoEntry: false });
    if (info && (!info.isFile() || info.nlink !== 1 || realpathSync(path) === original)) {
      fail(409, '请为草稿指定独立的普通文件副本');
    }
    const content = info ? readFileSync(path, 'utf8') : null;
    if (cache?.content === content) return cache;
    let draft;
    let upgrading = false;
    if (content === null) {
      draft = initialDraft(scope);
    } else {
      let saved;
      try {
        saved = JSON.parse(content);
      } catch {
        fail(409, invalid);
      }
      upgrading = !legacy && saved?.format === legacyFormat;
      draft = upgrading ? upgrade(scope, methods, saved) : restore(scope, saved);
    }
    if (draft.revision < lastRevision) fail(409, '草稿已移除或回退，请核对文件并重启服务');
    lastRevision = draft.revision;
    cache = { draft, content, upgrading };
    return cache;
  }

  function apply(command) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    let descriptor;
    try {
      descriptor = openSync(pending, 'wx', 0o600);
    } catch (error) {
      if (error.code === 'EEXIST') fail(409, '草稿写入中，请稍后重试。若持续失败，请停服并检查草稿旁的 .lock 文件');
      throw error;
    }
    let saved = false;
    try {
      let draft, content;
      try {
        const loaded = load();
        draft = loaded.draft;
        change(draft, scope, command, new Date().toISOString());
        if (draft.revision === lastRevision && !loaded.upgrading) return state(draft);
        cache = undefined;
        content = JSON.stringify(snapshot(draft, scope));
        writeFileSync(descriptor, content);
        fsyncSync(descriptor);
      } finally {
        closeSync(descriptor);
      }
      renameSync(pending, path);
      saved = true;
      lastRevision = draft.revision;
      cache = { draft, content, upgrading: false };
      return state(draft);
    } finally {
      if (!saved) unlinkSync(pending);
    }
  }

  return { read: () => state(load().draft), apply };
}
