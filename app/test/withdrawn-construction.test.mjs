import assert from 'node:assert/strict';
import test from 'node:test';
import {buildPaper, content} from '../flow.mjs';
import {quotaPreview} from '../public/flow-selection.js';

const term = '7b';
const methodId = '17-angle-sum-difference-construction';
const blocked = [1, 2].map(n => '7b-adapted-' + methodId + '-ind-' + n);
const lessonId = '7b-normal-pdf90-q8';
const profile = {taught:{}, taughtRevisions:{}, papers:[]};
for (const book of Object.values(content.terms)) {
  const key = '2026:' + book.id;
  profile.taught[key] = book.methods.map(m => m.id);
  profile.taughtRevisions[key] = Object.fromEntries(book.methods.map(m => [m.id, m.methodRevision ?? m.revision ?? 1]));
}
const options = {year:'2026', purpose:'check', order:'easy', maxLevel:4, repeatPolicy:'new-only',
  includeAdapted:true, quotaRows:[{term,chapterIds:[17],methodIds:[methodId],version:'mixed',count:1}]};

test('withdrawn exercises cannot return through a quota row or a chapter review', () => {
  const book = content.terms[term];
  const method = book.methods.find(m => m.id === methodId);
  assert.deepEqual(method.lessonQuestionIds, [lessonId]);
  assert.ok(book.questions.some(q => q.id === lessonId));
  assert.ok(blocked.every(id => !book.questions.some(q => q.id === id)));
  assert.deepEqual(method.test, []);
  assert.deepEqual(method.delayedCheck, []);
  for (const checkStage of ['immediate','delayed']) {
    assert.throws(() => buildPaper({...options, checkStage}, profile), err => err.status === 409);
  }
  for (const methodIds of [[methodId], []]) {
    const row = {...options.quotaRows[0], methodIds};
    const result = quotaPreview(content.terms, {...options,purpose:'review',checkStage:'any',quotaRows:[row]}, profile);
    assert.ok(result.rows[0].eligible.every(q => !blocked.includes(q.id)));
  }
  const neighbor = {...options.quotaRows[0], methodIds:['17-copy-angle-sss']};
  assert.equal(buildPaper({...options,checkStage:'immediate',quotaRows:[neighbor]}, profile).items.length, 1);
});
