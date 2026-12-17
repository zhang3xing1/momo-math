import { resolve } from 'node:path';
import { loadCatalog } from './bank-admin/catalog.mjs';
import { createStore } from './bank-admin/store.mjs';
import { content, fail } from './flow-domain.mjs';
import { profileStore } from './flow-store.mjs';

const banks = new Map();
let catalog, byId, index, initialBatches;

function prepareCatalog() {
  catalog = loadCatalog(content);
  byId = new Map(catalog.questions.map(question => [question.id, question]));
  initialBatches = ['paper', 'classroom'].map(key => ({
    ids: catalog.questions.filter(question => question.allowed[key] &&
      (key === 'paper' || question.role !== 'practice' || !question.phase)).map(question => question.id),
    patch: { [key]: true }, reason: '沿用原规则',
  })).filter(batch => batch.ids.length);
}

function integratedStore(file) {
  const store = createStore({ file, catalog });
  const offset = initialBatches.length;
  function visible(state) {
    state.history = state.history.slice(0, state.revision - offset);
    for (const entry of state.history) entry.revision -= offset;
    state.revision -= offset;
    return state;
  }
  function read() {
    const state = store.read();
    if (state.revision >= offset) return visible(state);
    for (const { ids, patch } of initialBatches.slice(state.revision)) {
      for (const id of ids) Object.assign(state.items[id], patch);
    }
    return { revision: 0, items: state.items, history: [] };
  }
  function apply(command) {
    if (!Number.isSafeInteger(command?.revision) || command.revision < 0) throw fail('请提供有效的设置版本。');
    if (command.undo === true && !read().history.some(entry => entry.undoable)) {
      throw fail('没有可撤销的批次。', 409);
    }
    if (!command.revision) {
      for (let revision = store.read().revision; revision < offset; revision++) {
        store.apply({ revision, ...initialBatches[revision] });
      }
    }
    return visible(store.apply({ ...command, revision: command.revision + offset }));
  }
  return { catalog, read, apply };
}

export function profileBank(dataDir, profile) {
  if (!/^FLOW-[a-f0-9]{16}$/.test(profile.id)) throw fail('学习档案不存在。', 404);
  const file = resolve(dataDir, 'bank', profile.id + '.json');
  let bank = banks.get(file);
  if (!bank) {
    if (!catalog) prepareCatalog();
    bank = integratedStore(file);
    if (banks.size >= 8) banks.delete(banks.keys().next().value);
  } else banks.delete(file);
  banks.set(file, bank);
  return bank;
}

export function channelPolicy(bank) {
  const { items, history } = bank.read();
  const touched = new Set(history.filter(entry => entry.undoable).flatMap(entry => entry.ids));
  const paperOff = [], classroomOff = [];
  for (const id of touched) {
    const { allowed } = byId.get(id);
    if (allowed.paper && !items[id].paper) paperOff.push(id);
    if (allowed.classroom && !items[id].classroom) classroomOff.push(id);
  }
  return { paperOff, classroomOff };
}

function sendCatalog(res, catalog) {
  if (!index) {
    const questions = catalog.questions.map(({ answer, steps, ...summary }) => summary);
    index = Buffer.from(JSON.stringify({ ...catalog, questions }));
  }
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': index.length,
  });
  res.end(index);
}

export async function serveBank({ req, res, url, action, profile, dataDir, json, body }) {
  if (action === 'state' && req.method === 'POST') {
    const command = await body(req);
    const profiles = profileStore(dataDir);
    const current = profiles.read(profile.id);
    if (current.key !== profile.key) throw fail('请重新打开该档案的教师入口。', 401);
    const bank = profileBank(dataDir, current);
    const state = bank.apply(command);
    if (state.revision !== command.revision) {
      current.bankPolicy = channelPolicy(bank);
      current.revision++;
      profiles.save(current);
    }
    return json(res, 200, state);
  }
  if (!['GET', 'HEAD'].includes(req.method)) throw fail('不支持此题库操作。', 405);
  const bank = profileBank(dataDir, profile);
  if (action === 'state') return json(res, 200, bank.read());
  if (action === 'catalog') return sendCatalog(res, bank.catalog);
  if (action !== 'question') throw fail('没有找到此接口。', 404);
  const ids = url.searchParams.getAll('id');
  if (ids.length !== 1 || !ids[0].trim()) throw fail('请指定一个题号。');
  const question = byId.get(ids[0]);
  if (!question) throw fail('未找到该题目。', 404);
  if (req.method === 'HEAD') return json(res, 200, null);
  const diagram = question.diagram;
  return json(res, 200, { ...question, diagram });
}
