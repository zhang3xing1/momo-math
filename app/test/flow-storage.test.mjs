import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.mjs';
import { content } from '../flow.mjs';
import { profileStore } from '../flow-store.mjs';

test('Flow imports only matching Rooms sources and leaves Rooms and teaching evidence unchanged', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'momo-import-'));
  const server = createApp({ dataDir });
  t.after(() => {
    server.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/flow/profiles`;
  const headers = { 'Content-Type': 'application/json' };
  const post = (url, body) => fetch(url, { headers, method: 'POST', body: JSON.stringify(body) });
  const { key, id, profile } = await (await post(url, { name: 'Synthetic' })).json();
  headers.Authorization = `Bearer ${key}`;
  const source = content.terms['6b'].questions[0];
  const room = JSON.stringify({
    teacherKey: 'synthetic-teacher',
    assessments: [{ items: [{ id: source.id }, { appQuestionId: source.id }, { id: 'unknown' }] }],
  });
  const file = path.join(dataDir, 'ABC234.json');
  fs.writeFileSync(file, room);
  const store = profileStore(dataDir),
    route = `${url}/${id}/import`;
  assert.equal((await post(route, { code: 'ABC234', year: '2025', key: 'learner' })).status, 401);
  assert.deepEqual(store.read(id), { ...profile, key });
  for (let i = 0; i < 2; i++) {
    const r = await post(route, { code: 'ABC234', year: '2025', key: 'synthetic-teacher' });
    assert.equal(r.status, 200);
    assert.deepEqual((await r.json()).sourceKeys, [source.sourceKey]);
  }
  const saved = store.read(id);
  assert.equal(saved.imports.length, 1);
  assert.deepEqual(saved.taught, {});
  assert.deepEqual(saved.results, {});
  assert.deepEqual(saved.papers, []);
  assert.equal(fs.readFileSync(file, 'utf8'), room);
});
