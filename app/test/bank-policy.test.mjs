import { test } from 'node:test';
import assert from 'node:assert/strict';
import { content, buildPaper } from '../flow.mjs';
import { quotaPreview } from '../public/flow-selection.js';

test('同一档案的出卷排除同时作用于配额预览和新卷，不影响旧卷及其他档案', () => {
  const taught = Object.fromEntries(Object.entries(content.terms).map(([term, book]) =>
    [`2026:${term}`, book.methods.map(method => method.id)]));
  const profile = { taught, papers: [], results: {}, imports: [] };
  const options = {
    year: '2026', purpose: 'check', maxLevel: 4, repeatPolicy: 'new-only', order: 'easy',
    quotaRows: [{ term: '6a', chapterIds: [1,3], methodIds: [], version: 'enhanced', count: 3, taughtOnly: true }],
  };
  const saved = buildPaper(options, profile);
  const excluded = saved.items[0].id;
  const changed = { ...profile, bankPolicy: { paperOff: [excluded] } };
  const preview = quotaPreview(content.terms, options, changed);
  assert.ok(preview.rows[0].contentDiagnostics.some(item => item.questionId === excluded && item.kind === 'paper-off'));
  assert.ok(preview.rows[0].eligible.every(item => item.id !== excluded));
  assert.ok(buildPaper(options, changed).items.every(item => item.id !== excluded));
  assert.ok(quotaPreview(content.terms, options, profile).rows[0].eligible.some(item => item.id === excluded));
  assert.equal(saved.items[0].id, excluded);
});
