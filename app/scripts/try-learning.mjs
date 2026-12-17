import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server.mjs';

const resume = process.env.MOMO_RESUME_DEMO;
const dataDir = resume ? realpathSync(resume) : join(mkdtempSync(join(tmpdir(), 'momo-local-')), 'demo');
if (resume) {
  if (!dataDir.startsWith(join(realpathSync(tmpdir()), 'momo-local-')) || !dataDir.endsWith('/demo')) {
    throw new Error('仅可恢复本机试用命令创建的临时示范目录。');
  }
} else {
  execFileSync(process.execPath, [fileURLToPath(new URL('./seed-learning.mjs', import.meta.url))], {
    env: { ...process.env, MOMO_DEMO: '1', DATA_DIR: dataDir }, stdio: 'inherit',
  });
}
const { id, key } = JSON.parse(readFileSync(join(dataDir, 'demo-entry.json'), 'utf8'));
const server = createApp({ dataDir });
const [handle] = server.listeners('request');
server.removeListener('request', handle);
server.on('request', (request, response) => {
  if (request.url !== '/try' && request.url !== '/try.js') return handle(request, response);
  if (request.method !== 'GET' || request.headers.host !== `127.0.0.1:${server.address().port}`) {
    response.writeHead(403).end();
    return;
  }
  const script = request.url === '/try.js';
  response.writeHead(200, {
    'Content-Type': script ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(script
    ? `import {remember} from '/flow-common.js';
       remember(${JSON.stringify({id, key, name: '小禾'})});
       location.replace('/#home');`
    : '<!doctype html><meta charset="utf-8"><title>Momo 数学 · 本机试用</title><script type="module" src="/try.js"></script>正在打开示范档案…');
});
server.listen(Number(process.env.PORT ?? 8790), '127.0.0.1', () => {
  console.log(`Momo 数学 · 本机试用 http://127.0.0.1:${server.address().port}/try`);
  console.log(`示范档案目录 ${dataDir}`);
});
