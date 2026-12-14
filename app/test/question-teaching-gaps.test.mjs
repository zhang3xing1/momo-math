import assert from 'node:assert/strict';
import test from 'node:test';
import {buildPaper, content} from '../flow.mjs';
import {quotaPreview} from '../public/flow-selection.js';

test('题目额外依赖按配额展示，确认当前修订后原题可以入卷', () => {
  const primary = '17-unspecified-right-vertex-cases';
  const dependency = '14-rotation-angle-cases';
  const companion = '18-triangle-angle-sum';
  const questionId = '7b-enhanced-pdf109-q27(3)';
  const profile = {taught: {}, taughtRevisions: {}, exposures: []};
  for (const [term, book] of Object.entries(content.terms)) {
    const key = '2026:' + term;
    profile.taught[key] = book.methods.map(method => method.id);
    profile.taughtRevisions[key] = Object.fromEntries(book.methods.map(method =>
      [method.id, method.methodRevision ?? method.revision ?? 1]));
  }
  const revisions = profile.taughtRevisions['2026:7a'];
  const current = revisions[dependency];
  revisions[dependency] = 'old-revision';
  const options = {year: '2026', purpose: 'check', maxLevel: 4,
    quotaRows: [{term: '7b', chapterIds: [17], methodIds: [primary], count: 1, version: 'enhanced'}]};
  const preview = () => quotaPreview(content.terms, options, profile);
  const row = options.quotaRows[0];
  const gaps = preview().rows[0].questionTeachingGaps;
  assert.equal(gaps.expand, true);
  assert.equal(gaps.questionCount, 1);
  assert.deepEqual(gaps.methods.map(({id, term, status, questions}) =>
    [id, term, status, questions.map(question => question.id)]), [[dependency, '7a', 'revision', [questionId]]]);
  assert.throws(() => buildPaper(options, profile), error => error.status === 409);
  row.methodIds.push(companion);
  assert.equal(preview().canGenerate, true);
  assert.equal(preview().rows[0].questionTeachingGaps.expand, false);
  row.count = 2;
  assert.equal(preview().rows[0].shortfall, 1);
  assert.equal(preview().rows[0].questionTeachingGaps.expand, true);
  row.methodIds.pop();
  row.count = 1;
  const additional = '16-perpendicular-angle-chain';
  profile.taught['2026:7b'] = profile.taught['2026:7b'].filter(id => id !== additional);
  const multiple = preview().rows[0].questionTeachingGaps;
  assert.equal(multiple.questionCount, 1);
  assert.deepEqual(new Set(multiple.methods.map(method => method.id)), new Set([dependency, additional]));
  assert.equal(multiple.methods.find(method => method.id === additional).status, 'untaught');
  profile.taught['2026:7b'].push(additional);
  const question = content.terms['7b'].questions.find(item => item.id === questionId);
  profile.exposures.push({sourceKey: question.sourceKey});
  assert.equal(preview().rows[0].questionTeachingGaps.questionCount, 0);
  profile.exposures.pop();
  revisions[dependency] = current;
  assert.equal(preview().rows[0].questionTeachingGaps.questionCount, 0);
  assert.deepEqual(buildPaper(options, profile).items.map(item => item.id), [questionId]);
});
