// Compare the serialized HTTP contract (including diagram links and inline bytes).
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root = resolve(process.argv[2] || 'app');
const baseline = process.argv[3] === '--baseline';
const manifest = JSON.parse(readFileSync(join(root, 'release-manifest.json')));
const { createApp } = await import(pathToFileURL(join(root, 'server.mjs')));
const dir = mkdtempSync(join(tmpdir(), 'momo-accept-'));
const server = createApp({ dataDir: dir, version: manifest.version });
try {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const health = await (await fetch(base + '/health')).json();
  assert.equal(health.ok, true);
  assert.equal(health.version, manifest.version);
  assert.equal(health.manifestVersion, manifest.version);
  assert.equal(health.sourceSha256, manifest.sourceSha256);
  const lock = JSON.parse(readFileSync(new URL(baseline ? '../content/baseline.lock.json' : '../content/bank.lock.json', import.meta.url)));
  assert.equal(health.flow.version, lock.version);
  assert.deepEqual(
    Object.fromEntries(Object.entries(health.flow.terms).map(([k, v]) => [k, [v.methods, v.questions]])),
    lock.counts,
  );
  const lines = readFileSync(new URL(baseline ? 'baseline.sha256' : 'catalog.sha256', import.meta.url), 'utf8')
    .trim()
    .split('\n');
  assert.equal(lines.length, 12);
  for (const line of lines) {
    const [term, assets, expected] = line.split(' ');
    const r = await fetch(`${base}/flow/catalog?term=${term}&assets=${assets}`, {
      headers: { 'Accept-Encoding': assets === 'linked' ? 'gzip' : 'identity' },
    });
    assert.equal(r.status, 200);
    const h = createHash('sha256');
    for await (const buf of r.body) h.update(buf);
    assert.equal(h.digest('hex'), expected, term + ' ' + assets);
  }
  console.log('PASS release health and 12 decoded catalog hashes');
} finally {
  server.close();
  rmSync(dir, { recursive: true, force: true });
}
