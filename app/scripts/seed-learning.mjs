import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { methodReferences } from '../public/flow-contract.js';
import { questionReadinessDiagnostics } from '../public/flow-selection.js';

const targetIds = ['7a-normal-pdf15-q1', '7a-normal-pdf17-q4'];
const terms = ['6a', '6b', '7a', '7b', '8a', '8b'];

function demoDirectory() {
  const { MOMO_DEMO, DATA_DIR } = process.env;
  if (MOMO_DEMO !== '1') throw new Error('仅限本机演示，请显式设置 MOMO_DEMO=1。');
  if (!DATA_DIR || !isAbsolute(DATA_DIR) || DATA_DIR.split(sep).includes('..')) {
    throw new Error('请显式指定全新隔离目录的绝对路径 DATA_DIR。');
  }
  const parent = realpathSync(dirname(DATA_DIR));
  const roots = [realpathSync(tmpdir())];
  if (process.platform !== 'win32') roots.push(realpathSync('/tmp'));
  const project = fileURLToPath(new URL('../../', import.meta.url));
  const dir = join(parent, basename(DATA_DIR));
  if (!roots.some(root => dir.startsWith(root + sep)) || dir.startsWith(project) || dir.split(sep).includes('.momo-math')) {
    throw new Error('DATA_DIR 必须位于项目和正式数据之外的临时目录中。');
  }
  return dir;
}

function teachingOrder(books) {
  const order = new Map();
  const visiting = new Set();
  function visit({ term, id, unresolved }) {
    const key = `${term}:${id}`;
    const method = books[term]?.methods.find(item => item.id === id);
    if (unresolved || !method || method.enabled === false || visiting.has(key)) throw new Error(`请核对先修方法 ${key}。`);
    if (order.has(key)) return;
    visiting.add(key);
    for (const reference of methodReferences(method, term)) visit(reference);
    visiting.delete(key);
    order.set(key, { term, methodId: id });
  }
  visit({ term: '7a', id: '10-07' });
  visit({ term: '6b', id: 'unit-ratio' });
  visit({ term: '7b', id: '15-02' });
  visit({ term: '8a', id: 'normal-two-square-roots' });
  visit({ term: '8a', id: 'normal-cube-root' });
  visit({ term: '8b', id: 'normal-coordinate-sign-distance' });
  visit({ term: '8b', id: 'normal-coordinate-equal-axis-distance' });
  return order;
}

async function createDemo(dataDir, createFlow, order, year) {
  const flow = createFlow({ dataDir, body: req => req.input, json: (res, status, value) => { res.value = value; } });
  const path = '/api/flow/profiles';
  async function request(method, route, input, key) {
    const headers = key ? { authorization: `Bearer ${key}` } : {};
    const response = {};
    await flow({ method, headers, input }, response, new URL(route, 'http://localhost'));
    return response.value;
  }
  const { id, key, profile } = await request('POST', path, { name: '小禾' });
  let revision = profile.revision;
  for (const method of order.values()) {
    const updated = await request('PATCH', `${path}/${id}/taught`, { ...method, year, taught: true, revision }, key);
    revision = updated.revision;
  }
  return { id, key };
}

function openPractice(bank, books, order, profile, year) {
  const originals = new Map(terms.flatMap(term => books[term].questions
    .filter(question => question.source?.kind === 'original').map(question => [question.id, question])));
  const state = bank.read();
  const ids = [];
  for (const question of bank.catalog.questions) {
    const original = originals.get(question.id);
    if (!original || state.items[question.id].family || !order.has(`${question.term}:${question.methodId}`)) continue;
    if (questionReadinessDiagnostics(original, books, question.term, profile, year).length) continue;
    if (question.hasDiagram && !question.diagram) continue;
    if (question.eligible && question.allowed.family) ids.push(question.id);
  }
  if (ids.length) bank.apply({ revision: state.revision, ids, patch: { family: true }, reason: '小禾示范档案的已讲方法练习' });
  return originals;
}

function verifyMap(map, bank, originals) {
  const { items } = bank.read();
  const catalog = new Map(bank.catalog.questions.map(question => [question.id, question]));
  const counts = Object.fromEntries(terms.map(term => [term, 0]));
  const target = new Set();
  for (const method of map.methods) {
    for (const { id, status } of method.questions) {
      const question = catalog.get(id);
      if (!method.taught || status !== 'new' || !items[id]?.family || !question?.eligible || !question.allowed.family) {
        throw new Error(`学习地图中的 ${id} 未通过示范档案核验。`);
      }
      if (!originals.has(id)) continue;
      counts[method.term]++;
      if (method.term === '7a' && method.id === '10-07') target.add(id);
    }
  }
  for (const term of terms) {
    if (!counts[term]) throw new Error(`${term} 尚无已讲且可练的原题。`);
  }
  if (target.size < 3 || !targetIds.every(id => target.has(id))) throw new Error('七上 10-07 可练原题不足或缺少指定题。');
  return { name: map.name, originals: counts, '7a:10-07': target.size };
}

async function seed() {
  const dataDir = demoDirectory();
  mkdirSync(dataDir, { mode: 0o700 });
  const { content } = await import('../flow-domain.mjs');
  const { createFlow } = await import('../flow-http.mjs');
  const { profileStore } = await import('../flow-store.mjs');
  const { profileBank } = await import('../integrated-bank.mjs');
  const { learningMap } = await import('../learning-domain.mjs');
  const order = teachingOrder(content.terms);
  const year = String(new Date().getFullYear());
  const entry = await createDemo(dataDir, createFlow, order, year);
  const profile = profileStore(dataDir).read(entry.id);
  const bank = profileBank(dataDir, profile);
  const originals = openPractice(bank, content.terms, order, profile, year);
  const summary = verifyMap(learningMap(profile, bank), bank, originals);
  writeFileSync(join(dataDir, 'demo-entry.json'), JSON.stringify(entry), { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify(summary));
}

seed().catch(error => {
  const message = error.code === 'EEXIST' ? 'DATA_DIR 已存在，请选择尚未创建的新目录。' : error.message;
  console.error('示范档案创建失败。' + message);
  process.exitCode = 1;
});
