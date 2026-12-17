import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { startServer } from './server.mjs';

const catalog = {
  version: 'test', terms: [{ id: '7a', title: '七上' }],
  chapters: [{ term: '7a', id: 10, title: '第十章' }],
  methods: [{ term: '7a', id: '10-07', title: '方法', chapter: 10, defaultInRoute: true }],
  questions: [{ id: 'q1', phase: true, eligible: true }],
};
const initial = {
  revision: 0,
  items: { q1: { family: true, classroom: true, paper: false, review: false, note: '' } },
  history: [],
};
const change = { revision: 0, ids: ['q1'], patch: { family: false, paper: true }, reason: '复核题干' };

async function fixture(context, apply, snapshot = catalog) {
  const directory = await mkdtemp(join(tmpdir(), 'bank-admin-server-'));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'private', 'draft.json');
  const publicDir = join(directory, 'public');
  await mkdir(publicDir);
  const commands = [];
  let state = initial;
  const server = await startServer({
    file, publicDir, port: 0,
    loadCatalog: () => snapshot,
    createStore(options) {
      assert.equal(options.file, file);
      assert.equal(options.catalog, snapshot);
      return {
        read: () => state,
        apply(command) {
          commands.push(command);
          state = apply(command);
          return state;
        },
      };
    },
  });
  context.after(() => new Promise(resolve => server.close(resolve)));
  const { address, port } = server.address();
  assert.equal(address, '127.0.0.1');
  const origin = `http://${address}:${port}`;
  const get = path => fetch(origin + path);
  const post = (command, headers = {}) => fetch(origin + '/api/state', {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json; charset=utf-8', ...headers },
    body: typeof command === 'string' ? command : JSON.stringify(command),
  });
  return { file, publicDir, origin, get, post, commands };
}

async function checkError(response, status, message) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.deepEqual(Object.keys(body), ['error']);
  assert.equal(typeof body.error, 'string');
  if (message) assert.equal(body.error, message);
}

test('reads the catalog and forwards both edits and undo to one local store', async context => {
  const changed = {
    revision: 1,
    items: { q1: { ...initial.items.q1, family: false, paper: true } },
    history: [{ revision: 1, at: new Date().toISOString(), ids: ['q1'], reason: change.reason, undoable: true }],
  };
  const undone = { ...initial, revision: 2 };
  const undo = { revision: 1, undo: true, reason: '复核完成' };
  const { file, get, post, commands } = await fixture(context, command => command.undo ? undone : changed);
  assert.equal((await stat(dirname(file))).mode & 0o077, 0);
  assert.deepEqual(await (await get('/api/catalog')).json(), catalog);
  assert.deepEqual(await (await get('/api/state')).json(), initial);
  assert.deepEqual(await (await post(change)).json(), changed);
  assert.deepEqual(await (await get('/api/state')).json(), changed);
  assert.deepEqual(await (await post(undo)).json(), undone);
  assert.deepEqual(commands, [change, undo]);
  assert.deepEqual(await (await get('/api/catalog')).json(), catalog);
});

test('caches the searchable index and reads details for the exact encoded id only', async context => {
  const row = {
    id: '七上 /题+号?x=5&y=3#%2F', term: '7a', chapter: 11, methodChapter: 10,
    methodId: '10-07', methodIds: ['10-07'], requiredMethods: [{ term: '7a', id: '10-07' }],
    role: 'example', level: '拓展', source: '教材', prompt: '题干\n选项'.repeat(200),
    hasDiagram: true, verified: false, publicationStatus: null, enabled: null, currentPhaseEnabled: false,
    duplicateOf: null, quarantined: false, candidate: false, eligible: false, phase: false,
    reasons: ['发布状态未填'], allowed: { family: false, classroom: false, paper: false },
  };
  const other = { id: 'other', hasDiagram: true };
  const detail = { answer: '答案', steps: ['第一步'], diagram: 'data:image/png;base64,AAAA' };
  const reads = [];
  const questions = [{
    ...row, privateMetadata: '不应返回',
    get prompt() { reads.push('prompt'); return row.prompt; },
    get answer() { reads.push('answer'); return detail.answer; },
    get steps() { reads.push('steps'); return detail.steps; },
    get diagram() { reads.push('diagram'); return detail.diagram; },
  }, { ...other, get diagram() { assert.fail('读取了另一题的图'); } }];
  const { origin, get } = await fixture(context, undefined, { ...catalog, questions });
  const path = '/api/question?id=' + encodeURIComponent(row.id);
  for (const route of ['/api/catalog', path]) {
    const response = await fetch(origin + route, { method: 'HEAD' });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '');
  }
  for (const route of ['/api/catalog', '/api/catalog?v=1']) {
    const response = await get(route);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { ...catalog, questions: [row, other] });
  }
  assert.deepEqual(reads, ['prompt']);
  assert.deepEqual(await (await get(path)).json(), { ...row, ...detail });
  assert.deepEqual(reads.filter(field => field !== 'prompt').sort(), ['answer', 'diagram', 'steps']);
});

test('rejects missing, ambiguous and unknown ids without resolving diagrams', async context => {
  const questions = [{ id: 'q1', hasDiagram: true, get diagram() { assert.fail('不应读图'); } }];
  const { get, origin } = await fixture(context, undefined, { ...catalog, questions });
  for (const query of ['', '?id=', '?id=%20', '?id=q1&id=q2']) {
    await checkError(await get('/api/question' + query), 400);
  }
  for (const id of ['unknown', '__proto__', 'constructor', 'q1%20']) {
    await checkError(await get('/api/question?id=' + id), 404);
  }
  await checkError(await fetch(origin + '/api/question?id=q1', { method: 'POST' }), 405);
});

test('returns null for absent diagrams and protects unexpected detail errors', async context => {
  const questions = [
    { id: 'none', hasDiagram: false, get diagram() { assert.fail('无图题不应读取图片'); } },
    { id: 'missing', hasDiagram: true, get diagram() { throw Object.assign(new Error('private'), { code: 'ENOENT' }); } },
    { id: 'broken', hasDiagram: true, get diagram() { throw Object.assign(new Error('private'), { status: 400 }); } },
  ];
  const { get } = await fixture(context, undefined, { ...catalog, questions });
  await checkError(await get('/api/question?id=broken'), 500, '本地服务处理失败，请检查题库和草稿文件');
  for (const id of ['none', 'missing']) {
    const result = await (await get('/api/question?id=' + id)).json();
    assert.equal(result.id, id);
    assert.equal(result.diagram, null);
    assert.equal(result.answer, '');
    assert.deepEqual(result.steps, []);
  }
});

test('rejects duplicate question ids across terms before listening', async context => {
  const questions = [{ id: 'dup', term: '7a' }, { id: 'dup', term: '8a' }];
  await assert.rejects(fixture(context, undefined, { ...catalog, questions }), /题号重复/);
});

test('rejects non-local hosts and missing or cross-origin writes', async context => {
  const { origin, post, commands } = await fixture(context);
  const body = JSON.stringify(change);
  await checkError(await fetch(origin + '/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }), 403);
  await checkError(await post(change, { origin: 'null' }), 403);
  await checkError(await post(change, { origin: 'http://127.0.0.1:1' }), 403);
  await checkError(await post(change, { 'Sec-Fetch-Site': 'cross-site' }), 403);
  const response = await new Promise((resolve, reject) => {
    request(origin + '/api/state', { headers: { host: 'other.invalid' } }, resolve).on('error', reject).end();
  });
  response.resume();
  assert.equal(response.statusCode, 403);
  assert.deepEqual(commands, []);
});

test('rejects invalid commands before calling the store', async context => {
  const { post, commands } = await fixture(context);
  await checkError(await post(change, { 'Content-Type': 'text/plain' }), 415);
  for (const body of ['{', '[]', 'null', '"text"']) await checkError(await post(body), 400);
  await checkError(await post({ note: '题'.repeat(350000) }), 413);
  assert.deepEqual(commands, []);
});

test('preserves validation and conflict errors but hides internal details', async context => {
  const { post, get } = await fixture(context, command => {
    if (command.undo) throw new Error('private draft path');
    throw Object.assign(new Error('请复核'), { status: command.revision ? 409 : 400 });
  });
  await checkError(await post(change), 400, '请复核');
  await checkError(await post({ ...change, revision: 1 }), 409, '请复核');
  const response = await post({ revision: 0, undo: true, reason: '撤销' });
  assert.equal(response.status, 500);
  assert.doesNotMatch((await response.json()).error, /private draft path/);
  assert.deepEqual(await (await get('/api/state')).json(), initial);
});

test('only serves the three public files and permitted methods', async context => {
  const { file, publicDir, origin, get, commands } = await fixture(context);
  for (const [name, type] of [['index.html', 'text/html'], ['app.js', 'text/javascript'], ['style.css', 'text/css']]) {
    await writeFile(join(publicDir, name), name);
    const response = await get(`/${name}?v=1`);
    assert.equal(response.headers.get('content-type'), `${type}; charset=utf-8`);
    assert.equal(await response.text(), name);
  }
  assert.equal(await (await get('/')).text(), 'index.html');
  await writeFile(file, 'private');
  await writeFile(join(publicDir, 'extra.txt'), 'extra');
  await rm(join(publicDir, 'app.js'));
  await symlink(file, join(publicDir, 'app.js'));
  for (const path of ['/app.js', '/extra.txt', '/server.mjs', '/..%2Fprivate%2Fdraft.json', '//index.html']) {
    await checkError(await get(path), 404);
  }
  await checkError(await fetch(origin + '/api/state', { method: 'PUT' }), 405);
  await checkError(await fetch(origin + '/api/catalog', { method: 'POST' }), 405);
  assert.deepEqual(commands, []);
});
