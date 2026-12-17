import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inventoryAvailability } from '../public/flow-inventory-status.js';
import { loadCatalog } from './catalog.mjs';
import { startServer } from './server.mjs';

const channels = ['family', 'classroom', 'paper'];
const current = '7a-normal-pdf15-q1';
const disabled = '7a-normal-pdf15-q2';
const read = file => readFileSync(new URL(`../${file}`, import.meta.url));
const readJson = file => JSON.parse(read(file).toString('utf8'));
const key = ({ term, id }) => `${term}:${id}`;
const primary = (term, methodId) => methodId.includes(':') ? methodId : `${term}:${methodId}`;

function diagramOf(question) {
  const file = question.studentDiagramAsset;
  if (!file) return question.diagram ?? null;
  assert.match(file, /^[a-f0-9]{64}\.(png|svg)$/);
  const bytes = read(`public/assets/${file}`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), file.split('.')[0]);
  const type = file.endsWith('.svg') ? 'svg+xml' : 'png';
  return `data:image/${type};base64,${bytes.toString('base64')}`;
}

function indexRecord({ id, role, level, methodId, methodIds, requiredMethods, chapter, verified,
  publicationStatus, enabled, currentPhaseEnabled, duplicateOf, quarantined, verification,
  prompt, parentSharedPrompt, studentContext, options, table, tables, figure, diagram, studentDiagramAsset, answer, steps }) {
  return { id, role, level, methodId, methodIds, requiredMethods, chapter, verified,
    publicationStatus, enabled, currentPhaseEnabled, duplicateOf, quarantined, verification: { status: verification?.status },
    prompt, parentSharedPrompt, studentContext, options, table, tables, figure, diagram, studentDiagramAsset, answer, steps };
}

function originalBank() {
  const { version, terms } = readJson('flow-content.json');
  const chapters = new Map();
  const methods = new Map();
  const questions = new Map();
  for (const [term, book] of Object.entries(terms)) {
    for (const chapter of book.chapters) chapters.set(`${term}:${chapter.id}`, chapter);
    for (const method of book.methods) methods.set(`${term}:${method.id}`, method);
    book.questions ??= book.questionFiles.flatMap(file => {
      const records = readJson(file);
      return term === '7a' ? records : records.map(indexRecord);
    });
    for (const question of book.questions) {
      assert.ok(!questions.has(question.id), `原始题号冲突：${question.id}`);
      questions.set(question.id, { term, question });
    }
  }
  const route = terms['7a'].methods.filter(method => method.chapter === 10 && method.defaultInRoute);
  const practice = terms['7a'].questions.filter(question => question.role === 'practice'
    && route.some(method => method.id === question.methodId));
  const baseline = practice.map(question => {
    const { studentDiagramAsset, ...record } = question;
    if (studentDiagramAsset) record.diagram = diagramOf(question);
    const candidate = record.verified === true && record.publicationStatus === 'ready'
      && !record.duplicateOf && !record.quarantined && record.verification?.status !== 'quarantined';
    const available = inventoryAvailability(record, '7a', {
      ...terms, '7a': { ...terms['7a'], questions: [record] },
    });
    return {
      id: record.id, methodId: record.methodId, candidate,
      eligible: candidate && available.state === 'admitted',
      phase: record.enabled === true && record.currentPhaseEnabled === true,
    };
  });
  return { version, terms, chapters, methods, questions, route, baseline };
}

const raw = originalBank();
const counts = rows => [rows.length, ...['candidate', 'eligible', 'phase'].map(
  field => rows.filter(row => row[field]).length,
)];

test('原始题库独立对账：六册、五种角色、七上原发布检查', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(raw.terms).map(([term, book]) => [term, book.questions.length])),
    { '6a': 369, '6b': 327, '7a': 2243, '7b': 2213, '8a': 2320, '8b': 2558 });
  assert.deepEqual([raw.chapters.size, raw.methods.size, raw.questions.size], [26, 1372, 10030]);
  const roles = {};
  for (const { question: { role } } of raw.questions.values()) roles[role] = (roles[role] ?? 0) + 1;
  assert.deepEqual(roles, { practice: 7616, teach: 1767, diagnostic: 16, test: 490, delayed: 141 });
  assert.equal(raw.route.length, 12);
  assert.deepEqual(counts(raw.baseline), [267, 216, 115, 27]);
  assert.deepEqual(counts(raw.baseline.filter(row => row.methodId === '10-07')), [48, 43, 9, 2]);
});

test('跨册重复题号必须报错', () => {
  const terms = {};
  for (const term of ['6a', '6b']) {
    const book = raw.terms[term];
    terms[term] = { ...book, questions: [{ ...book.questions[0], id: 'same-id' }] };
  }
  assert.throws(() => loadCatalog({ version: raw.version, terms }), /重复|冲突|duplicate/i);
});

function checkInventory(catalog) {
  assert.equal(catalog.version, raw.version);
  assert.deepEqual(new Map(catalog.terms.map(book => [book.id, book.title])),
    new Map(Object.entries(raw.terms).map(([term, book]) => [term, book.title])));
  assert.equal(catalog.terms.length, 6);
  for (const [rows, originals, fields] of [
    [catalog.chapters, raw.chapters, ['id', 'title']],
    [catalog.methods, raw.methods, ['id', 'chapter', 'title', 'defaultInRoute']],
  ]) {
    assert.equal(rows.length, originals.size);
    assert.equal(new Set(rows.map(key)).size, originals.size);
    for (const row of rows) {
      const original = originals.get(key(row));
      assert.ok(original, key(row));
      for (const field of fields) assert.equal(row[field], original[field], `${key(row)} ${field}`);
    }
  }
  assert.equal(catalog.questions.length, raw.questions.size);
  assert.equal(new Set(catalog.questions.map(row => row.id)).size, raw.questions.size);
  for (const [methodId, chapters] of [
    ['enhanced-nonnegative-zero', { '8a': 19, '8b': 24 }],
    ['enhanced-quadratic-parameter-degeneration', { '8a': 21, '8b': 25 }],
  ]) {
    const matches = catalog.questions.filter(row => row.methodId === methodId);
    assert.deepEqual(Object.fromEntries(matches.map(row => [row.term, row.methodChapter])), chapters);
  }
  for (const row of catalog.questions) {
    const { id } = row;
    assert.ok(raw.questions.has(id), id);
    const { term, question } = raw.questions.get(id);
    const method = raw.methods.get(primary(term, question.methodId));
    assert.equal(row.term, term, id);
    assert.equal(row.methodChapter, method.chapter, id);
    assert.equal(row.chapter, question.chapter ?? method.chapter, id);
    for (const field of ['role', 'methodId', 'level', 'verified', 'enabled', 'currentPhaseEnabled',
      'publicationStatus', 'duplicateOf']) assert.equal(row[field], question[field] ?? null, `${id} ${field}`);
    assert.ok(Array.isArray(row.methodIds) && row.methodIds.every(value => typeof value === 'string'), id);
    for (const ref of question.methodIds ?? []) assert.ok(row.methodIds.includes(ref), `${id} ${ref}`);
    const required = new Set(row.requiredMethods.map(key));
    for (const ref of question.requiredMethods ?? []) assert.ok(required.has(key(ref)), `${id} ${key(ref)}`);
    assert.ok(typeof row.source === 'string' && row.source.trim(), id);
    const parts = [question.prompt, question.parentSharedPrompt, question.studentContext, ...(question.options ?? [])];
    for (const table of [question.table, ...(question.tables ?? [])]) {
      if (table) parts.push(...(table.headers ?? table.columns ?? []), ...(table.rows ?? []).flat());
    }
    for (const part of parts) if (part != null) assert.ok(row.prompt.includes(String(part).trim()), `${id} 缺少题面：${part}`);
    assert.equal(row.hasDiagram, Boolean(question.diagram || question.studentDiagramAsset || question.figure), id);
    for (const field of ['answer', 'steps', 'diagram', 'solution', 'sourceRefs', 'verification', 'studentDiagramAsset']) {
      assert.ok(!Object.hasOwn(row, field), `${id} 列表夹带 ${field}`);
    }
  }
}

function checkRoute(catalog) {
  const route = catalog.methods.filter(method => method.term === '7a' && method.chapter === 10 && method.defaultInRoute);
  assert.deepEqual(new Set(route.map(method => method.id)), new Set(raw.route.map(method => method.id)));
  const rows = catalog.questions.filter(row => row.term === '7a' && row.role === 'practice'
    && route.some(method => method.id === row.methodId));
  assert.deepEqual(counts(rows), [267, 216, 115, 27]);
  assert.deepEqual(counts(rows.filter(row => row.methodId === '10-07')), [48, 43, 9, 2]);
  assert.equal(rows.filter(row => row.chapter !== 10).length, 21);
  const byId = new Map(rows.map(row => [row.id, row]));
  for (const expected of raw.baseline) {
    const actual = byId.get(expected.id);
    assert.ok(actual, expected.id);
    for (const field of Object.keys(expected)) assert.equal(actual[field], expected[field], `${expected.id} ${field}`);
  }
}

function checkDefaults(rows, state) {
  assert.equal(state.revision, 0);
  assert.deepEqual(state.history, []);
  assert.equal(Object.keys(state.items).length, raw.questions.size);
  for (const row of rows) {
    const { id, allowed } = row;
    const { question } = raw.questions.get(id);
    const quarantined = question.quarantined === true || question.publicationStatus === 'quarantined'
      || question.verification?.status === 'quarantined';
    assert.equal(row.quarantined, quarantined, id);
    const phase = question.enabled === true && question.currentPhaseEnabled === true;
    assert.equal(row.phase, phase, id);
    for (const field of ['eligible', 'candidate']) assert.equal(typeof row[field], 'boolean', id);
    assert.ok(Array.isArray(row.reasons) && row.reasons.every(reason => typeof reason === 'string'), id);
    if (question.enabled === false || quarantined || question.duplicateOf || !question.verified
      || ['blocked', 'disabled', 'deferred'].includes(question.publicationStatus)) {
      assert.equal(row.eligible, false, id);
      assert.ok(row.reasons.length, id);
    }
    for (const channel of channels) {
      assert.equal(typeof allowed[channel], 'boolean', id);
      if (!row.eligible) assert.equal(allowed[channel], false, id);
    }
    const enabled = question.role === 'practice' && phase && row.eligible;
    assert.deepEqual(state.items[id], {
      family: enabled && allowed.family, classroom: enabled && allowed.classroom,
      paper: false, review: false, note: '',
    }, id);
  }
  assert.deepEqual(state.items[current], { family: true, classroom: true, paper: false, review: false, note: '' });
  const initialPractice = [...raw.questions.values()].filter(({ question }) => question.role === 'practice'
    && question.enabled === true && question.currentPhaseEnabled === true).map(({ question }) => question.id);
  assert.equal(initialPractice.length, 258);
  for (const channel of ['family', 'classroom']) {
    const selected = Object.keys(state.items).filter(id => state.items[id][channel]);
    assert.deepEqual(new Set(selected), new Set(initialPractice), channel);
  }
}

async function request(server, path, command, status = 200) {
  const origin = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(origin + '/api/' + path, {
    signal: AbortSignal.timeout(15000),
    ...(command && {
      method: 'POST', body: JSON.stringify(command), headers: { Origin: origin, 'Content-Type': 'application/json' },
    }),
  });
  const body = await response.text();
  assert.equal(response.status, status, `${path} HTTP ${response.status}: ${body.slice(0, 160)}`);
  if (path === 'catalog') {
    assert.ok(!/data:image|file:\/\/|\/Users\/|\/assets\//i.test(body), '列表夹带图片或本机路径');
  }
  const value = JSON.parse(body);
  if (status !== 200) assert.ok(value.error);
  return value;
}

async function checkDetails(server, rows, reads) {
  assert.deepEqual(reads, []);
  const samples = new Set([current, disabled, '7b-enhanced-pdf7-q27(1①)']);
  for (const book of Object.values(raw.terms)) {
    samples.add(book.questions.find(question => question.studentDiagramAsset || question.diagram).id);
    for (const question of book.questions) if (question.figure && !question.diagram) samples.add(question.id);
  }
  for (const role of ['diagnostic', 'delayed', 'test']) samples.add(rows.find(row => row.role === role).id);
  for (const id of samples) {
    const { question } = raw.questions.get(id);
    const row = rows.find(item => item.id === id);
    const { answer, steps, diagram, ...metadata } = await request(server, 'question?id=' + encodeURIComponent(id));
    assert.deepEqual(metadata, row, id);
    assert.equal(answer, question.answer, id);
    assert.deepEqual(steps, question.steps, id);
    if (question.figure && !question.diagram && !question.studentDiagramAsset) {
      assert.match(diagram, /^data:image\/svg\+xml;base64,/);
      assert.match(Buffer.from(diagram.split(',')[1], 'base64').toString(), /<svg\b[\s\S]+<\/svg>/);
    } else assert.ok(diagram === diagramOf(question), id + ' 题图内容与原件不符');
    assert.ok(reads.every(value => value === id), id + ' 读取了其他题图');
    if (diagram) assert.ok(reads.length, id);
    reads.length = 0;
  }
}

async function edit(server, previous, ids, patch, reason) {
  const next = await request(server, 'state', { revision: previous.revision, ids, patch, reason });
  assert.equal(next.revision, previous.revision + 1);
  assert.equal(next.history[0].reason, reason);
  assert.deepEqual(next.history[0].ids, ids);
  assert.deepEqual(next.history.slice(1), previous.history);
  const expected = { ...previous.items };
  for (const id of ids) expected[id] = { ...expected[id], ...patch };
  assert.deepEqual(next.items, expected, reason);
  return next;
}

async function checkDraft(server, initial, restart) {
  for (const channel of channels) {
    await request(server, 'state', {
      revision: 0, ids: [current, disabled], patch: { [channel]: true, review: true }, reason: '禁用题整批拒绝',
    }, 400);
  }
  for (const [id, channel] of [['U082-3', 'family'], ['U007-11', 'classroom'], ['7b-normal-pdf20-q13(1)', 'paper']]) {
    await request(server, 'state', {
      revision: 0, ids: [id], patch: { [channel]: true }, reason: '内容通过准入但渠道受限',
    }, 400);
  }
  assert.deepEqual(await request(server, 'state'), initial);
  const family = await edit(server, initial, [current], { family: false }, '单独关闭家庭');
  await request(server, 'state', { revision: 0, ids: [current], patch: { review: true }, reason: '拒绝旧版本' }, 409);
  const classroom = await edit(server, family, ['U082-3'], { classroom: true }, '单独开启教学题课堂');
  const paper = await edit(server, classroom, [current, 'U007-11'], { paper: true }, '练习与诊断题单独开启出卷');
  const batch = await edit(server, paper, [disabled, 'U082-3', '8b-normal-pdf5-q3'],
    { review: true, note: '复核来源与图' }, '跨册复核');
  const restarted = await restart();
  assert.deepEqual(await request(restarted, 'state'), batch);
  let state = batch;
  for (const previous of [paper, classroom, family, initial]) {
    const reason = '撤销：' + previous.revision;
    const next = await request(restarted, 'state', { revision: state.revision, undo: true, reason });
    assert.equal(next.revision, state.revision + 1);
    assert.deepEqual(next.items, previous.items, reason);
    assert.equal(next.history[0].reason, reason);
    assert.equal(next.history[0].undoable, false);
    assert.deepEqual(next.history.filter(entry => entry.undoable), previous.history);
    state = next;
  }
  assert.deepEqual(await request(restarted, 'state'), state);
  checkRoute(await request(restarted, 'catalog'));
}

test('本机 HTTP 全链路', async context => {
  const directory = mkdtempSync(join(tmpdir(), 'momo-bank-integration-'));
  const file = join(directory, 'draft.json');
  const reads = [];
  let server;
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
  }
  context.after(async () => {
    await stop();
    rmSync(directory, { recursive: true, force: true });
  });
  server = await startServer({ port: 0, file, loadCatalog() {
    const catalog = loadCatalog();
    catalog.questions = catalog.questions.map(question => new Proxy(question, {
      get(target, field) {
        if (field === 'diagram') reads.push(target.id);
        return target[field];
      },
    }));
    return catalog;
  } });
  const catalog = await request(server, 'catalog');
  const initial = await request(server, 'state');
  await context.test('轻量索引覆盖每道原题，跨册同名方法各自归属', () => checkInventory(catalog));
  await context.test('七上跨章练习逐题匹配原发布检查', () => checkRoute(catalog));
  await context.test('只在详情读取本题图像，六册答案、步骤、图片逐字节匹配', () =>
    checkDetails(server, catalog.questions, reads));
  await context.test('禁用与未填分离，三渠道逐题核对初始值', () => checkDefaults(catalog.questions, initial));
  await context.test('拒绝越权和旧版本，独立保存、批量复核、重启与逐批撤销', () =>
    checkDraft(server, initial, async () => {
      await stop();
      server = await startServer({ port: 0, file });
      return server;
    }));
});
