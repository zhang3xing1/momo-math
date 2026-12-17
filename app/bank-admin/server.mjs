import { once } from 'node:events';
import { constants, existsSync, realpathSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const host = '127.0.0.1';
const maxBytes = 1024 * 1024;
const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/style.css', ['style.css', 'text/css']],
]);

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(body);
}

function json(response, status, value) {
  sendJson(response, status, JSON.stringify(value));
}

function questionIndex({
  id, term, chapter, methodId, methodChapter, methodIds, requiredMethods,
  source, level, role, prompt, hasDiagram, verified, publicationStatus,
  enabled, currentPhaseEnabled, duplicateOf, quarantined, candidate, eligible, phase, reasons, allowed,
}) {
  return {
    id, term, chapter, methodId, methodChapter, methodIds, requiredMethods,
    source, level, role, prompt, hasDiagram, verified, publicationStatus,
    enabled, currentPhaseEnabled, duplicateOf, quarantined, candidate, eligible, phase, reasons, allowed,
  };
}

function indexCatalog({ version, terms, chapters, methods, questions }) {
  const byId = new Map();
  for (const question of questions) {
    if (byId.has(question.id)) throw new Error(`题号重复：${question.id}`);
    byId.set(question.id, question);
  }
  const body = Buffer.from(JSON.stringify({ version, terms, chapters, methods, questions: questions.map(questionIndex) }));
  return { body, byId };
}

function questionDetail(question) {
  const { answer, steps } = question;
  let diagram = null;
  if (question.hasDiagram !== false) {
    try {
      diagram = question.diagram ?? null;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return {
    ...questionIndex(question), answer: answer ?? '',
    steps: Array.isArray(steps) ? steps : [], diagram,
  };
}

async function readCommand(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBytes) {
      request.resume();
      throw Object.assign(new Error('请求超过 1 MiB'), { status: 413 });
    }
    chunks.push(chunk);
  }
  let command;
  try {
    command = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw Object.assign(new Error('请提交有效的 UTF-8 JSON'), { status: 400 });
  }
  if (!command || typeof command !== 'object' || Array.isArray(command)) {
    throw Object.assign(new Error('请提交 JSON 对象'), { status: 400 });
  }
  return command;
}

async function route(request, response, { index, store, publicDir }) {
  const authority = `${host}:${request.socket.localPort}`;
  if (request.headers.host !== authority) return json(response, 403, { error: '请使用本机服务地址' });

  const path = request.url.split('?', 1)[0];
  const asset = assets.get(path);
  if (!asset && path !== '/api/catalog' && path !== '/api/question' && path !== '/api/state') {
    return json(response, 404, { error: '未找到该资源' });
  }

  if (path === '/api/state' && request.method === 'POST') {
    const site = request.headers['sec-fetch-site'];
    if (request.headers.origin !== `http://${authority}` || (site && site !== 'same-origin')) {
      return json(response, 403, { error: '仅允许同源写入草稿' });
    }
    const type = request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
    if (type !== 'application/json') return json(response, 415, { error: '仅支持 application/json' });
    const command = await readCommand(request);
    return json(response, 200, store.apply(command));
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', path === '/api/state' ? 'GET, HEAD, POST' : 'GET, HEAD');
    return json(response, 405, { error: '不支持该请求方法' });
  }
  if (path === '/api/catalog') return sendJson(response, 200, index.body);
  if (path === '/api/question') {
    const ids = new URLSearchParams(request.url.slice(path.length)).getAll('id');
    if (ids.length !== 1 || !ids[0].trim()) return json(response, 400, { error: '请指定一个题号' });
    const question = index.byId.get(ids[0]);
    if (!question) return json(response, 404, { error: '未找到该题目' });
    if (request.method === 'HEAD') return sendJson(response, 200);
    return json(response, 200, questionDetail(question));
  }
  if (path === '/api/state') return json(response, 200, store.read());

  const [name, type] = asset;
  const body = await readFile(join(publicDir, name), { flag: constants.O_RDONLY | constants.O_NOFOLLOW });
  response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8` });
  response.end(body);
}

export async function startServer({
  port = process.env.PORT ?? 8786,
  file = process.env.BANK_ADMIN_FILE || join(homedir(), '.momo-math', 'bank-admin', 'six-books.json'),
  publicDir = fileURLToPath(new URL('./public/', import.meta.url)),
  loadCatalog,
  createStore,
} = {}) {
  if (!/^\d+$/.test(port) || Number(port) > 65535) throw new Error('PORT 必须是 0 到 65535 之间的整数');
  loadCatalog ??= (await import('./catalog.mjs')).loadCatalog;
  createStore ??= (await import('./store.mjs')).createStore;
  const catalog = loadCatalog();
  const index = indexCatalog(catalog);
  file = resolve(file);
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const store = createStore({ file, catalog });
  const server = createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    try {
      await route(request, response, { index, store, publicDir });
    } catch (error) {
      const path = request.url.split('?', 1)[0];
      if (path === '/api/state' && [400, 409, 413].includes(error.status)) {
        return json(response, error.status, { error: error.message });
      }
      if (['ENOENT', 'ELOOP'].includes(error.code) && assets.has(path)) {
        return json(response, 404, { error: '未找到该资源' });
      }
      json(response, 500, { error: '本地服务处理失败，请检查题库和草稿文件' });
    }
  });
  server.listen(Number(port), host);
  await once(server, 'listening');
  return server;
}

const entry = process.argv[1];
if (entry && existsSync(entry) && fileURLToPath(import.meta.url) === realpathSync(entry)) {
  process.umask(0o077);
  const server = await startServer();
  console.log(`Momo 数学题库管理中心 http://${host}:${server.address().port}/`);
}
