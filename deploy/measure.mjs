// Run with node --expose-gc. No classroom data is needed or read.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root = path.resolve(process.argv[2] || 'app');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'momo-measure-'));
process.env.DATA_DIR = dir;
const now = () => performance.now(),
  start = now();
const { createApp } = await import(pathToFileURL(path.join(root, 'server.mjs')));
const server = createApp({ dataDir: dir });
try {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/flow`;
  const stats = { node: process.version, startMs: Math.round(now() - start) };
  global.gc?.();
  stats.rssMiB = Math.round(process.memoryUsage().rss / 2 ** 20);
  const { terms } = await (await fetch(base + '/terms')).json();
  async function catalogs() {
    const t = now();
    let wire = 0,
      decoded = 0;
    await Promise.all(
      terms.map(async ({ id }) => {
        const r = await fetch(base + '/catalog?assets=linked&term=' + id, {
          headers: { 'Accept-Encoding': 'gzip' },
        });
        assert.equal(r.headers.get('content-encoding'), 'gzip');
        wire += Number(r.headers.get('content-length'));
        const bytes = await r.arrayBuffer();
        decoded += bytes.byteLength;
        assert.equal(JSON.parse(Buffer.from(bytes)).id, id);
      }),
    );
    return { ms: Math.round(now() - t), wire, decoded };
  }
  stats.cold = await catalogs();
  stats.warm = await catalogs();
  const { content } = await import(pathToFileURL(path.join(root, 'flow.mjs')));
  const { id, key } = await (
    await fetch(base + '/profiles', {
      method: 'POST',
      body: JSON.stringify({ name: 'Synthetic' }),
      headers: { 'Content-Type': 'application/json' },
    })
  ).json();
  const file = path.join(dir, id + '.json'),
    p = JSON.parse(fs.readFileSync(file));
  const book = content.terms['6b'];
  p.papers = Array.from({ length: 400 }, (_, i) => ({
    id: 'F-' + String(i).padStart(16, '0'),
    options: { year: '2026', term: '6b' },
    items: book.questions.slice(0, process.argv.includes('--large') ? 100 : 12),
  }));
  fs.writeFileSync(file, JSON.stringify(p));
  stats.profileBytes = fs.statSync(file).size;
  const samples = [];
  for (let revision = 0; revision < 9; revision++) {
    const t = now();
    const r = await fetch(base + '/profiles/' + id + '/results/' + p.papers[0].id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        revision,
        entries: { [book.questions[0].id]: { status: 'correct', evidence: '合成' } },
      }),
    });
    assert.equal((await r.json()).revision, revision + 1);
    samples.push(Math.round(now() - t));
  }
  assert.equal(JSON.parse(fs.readFileSync(file)).results[p.papers[0].id].revision, 9);
  stats.patchMedianMs = samples.sort((a, b) => a - b)[4];
  stats.patchMaxMs = samples[8];
  console.log(JSON.stringify(stats));
} finally {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
