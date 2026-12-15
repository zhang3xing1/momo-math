// Compare the accepted main checkout against the new content using unchanged runtime rules.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { content as current } from '../app/flow.mjs';
import { questionDiagnostics } from '../app/public/flow-contract.js';
import { quotaPreview, independentQuestionKeys } from '../app/public/flow-selection.js';
import { studentView } from '../app/flow-student.mjs';
import { taughtProfile } from '../app/test/teaching-fixture.mjs';

assert.ok(process.argv[2], 'Pass path to app exported from 0b282d3');
const root = resolve(process.argv[2]);
const { content: old } = await import(pathToFileURL(join(root, 'flow.mjs')));
const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url)));
const lock = read('bank.lock.json');
assert.equal(old.version, read('baseline.lock.json').version);
assert.equal(current.version, lock.version);
const upper = structuredClone(current.terms['6a']);
assert.equal(upper.questions.length, lock.counts['6a'][1]);
const lower = structuredClone(current.terms['6b']);
for (const [name, digest] of Object.entries(lock.six)) {
  const bytes = readFileSync(new URL('patches/' + name, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest, name);
}
for (const book of [upper,lower]) {
  const inherited = read('chapter3.lock.json').counts[book.id][1];
  assert.equal(book.questions.length, lock.counts[book.id][1]);
  const extra = book.questions.splice(inherited);
  for (const q of extra) {
    assert.ok(q.id.startsWith('S6-'));
    assert.equal(q.checkStage,'delayed');
    assert.deepEqual(questionDiagnostics(q,book.id),[],q.id);
  }
  for (const method of book.methods) {
    const ids = extra.filter(q=>q.methodId===method.id).map(q=>q.id);
    assert.deepEqual(method.test.splice(method.test.length-ids.length),ids);
    method.counts.practice -= ids.length;
    method.counts.delayedCheck -= ids.length;
    if(book.id==='6a' && method.chapter===1) method.counts.delayedCheck += method.counts.diagnostic;
  }
}
const added = upper.questions.splice(old.terms['6a'].questions.length);
assert.equal(added.length, 142);
for (const [name, digest] of Object.entries(lock.chapter3)) {
  const bytes = readFileSync(new URL('patches/' + name, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest, name);
}
for (const question of added) {
  assert.deepEqual(questionDiagnostics(question, '6a'), [], question.id);
  assert.equal(question.id, `C3-${question.source.pdf}-${question.source.number}`);
  assert.equal(question.source.kind, 'original');
  assert.ok(upper.methods.some(m => m.chapter === 3 && m.id === question.methodId));
}
for (const method of upper.methods.filter(m => m.chapter === 3)) {
  const extra = added.filter(q => q.methodId === method.id);
  assert.deepEqual(method.test.splice(method.test.length - extra.length), extra.map(q => q.id));
  method.counts.practice -= extra.length;
  method.counts.immediatePractice -= extra.filter(q => q.checkStage === 'immediate').length;
  method.counts.delayedCheck -= extra.filter(q => q.checkStage === 'delayed').length;
}
console.log(JSON.stringify({ term: '6a', added: added.length, comparison: 'inherited only' }));
const content = { ...current, terms: { ...current.terms, '6a': upper, '6b': lower } };
const expected = structuredClone(old);
expected.version = lock.version;
const fields = {};
for (const name of Object.keys(lock.patches)) {
  const bytes = readFileSync(new URL('patches/' + name, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), lock.patches[name], name);
  const term = name.split('.')[0],
    patch = JSON.parse(bytes);
  const stats = (fields[term] ??= {});
  for (const kind of ['methods', 'questions']) {
    const records = new Map(expected.terms[term][kind].map((r) => [r.id, r]));
    for (const [id, delta] of Object.entries(patch[kind])) {
      const record = records.get(id),
        guide = kind === 'methods';
      if (guide) assert.deepEqual(Object.keys(delta), ['guide']);
      const target = guide ? record.guide : record;
      for (const [key, value] of Object.entries(guide ? delta.guide : delta)) {
        assert.ok((guide ? ['boundary', 'pitfalls'] : ['difficultyReason', 'purpose']).includes(key));
        assert.ok(!target[key] || target[key].length === 0, id + ' ' + key);
        if (key === 'difficultyReason') assert.ok(value.startsWith('编写判断（未实测）：'), id);
        if (key === 'purpose') assert.deepEqual(questionDiagnostics(record, term), [], id);
        target[key] = value;
        stats[key] = (stats[key] ?? 0) + 1;
      }
    }
  }
}
const { terms: oldBooks, ...oldHeader } = expected;
const { terms: newBooks, ...newHeader } = content;
assert.deepEqual(newHeader, oldHeader);
assert.deepEqual(Object.keys(newBooks), Object.keys(oldBooks));
const snapshot = ({ questions }) =>
  studentView({ items: questions, options: {}, studentPresentationVersion: 2 });
const profile = taughtProfile(old.terms);
assert.deepEqual(taughtProfile(content.terms), profile);
const families = (terms) => independentQuestionKeys(Object.values(terms).flatMap((t) => t.questions));
assert.deepEqual(families(content.terms), families(old.terms));
for (const [term, book] of Object.entries(content.terms)) {
  const before = old.terms[term];
  const { questions, ...meta } = book;
  const { questions: expectedQuestions, ...expectedMeta } = expected.terms[term];
  assert.deepEqual(meta, expectedMeta);
  assert.equal(questions.length, expectedQuestions.length);
  let publishable = 0;
  for (const [i, q] of questions.entries()) {
    assert.deepEqual(q, expectedQuestions[i], q.id);
    if (!before.questions[i].difficultyReason && q.difficultyReason) {
      assert.ok(
        !q.inventoryOnly && q.publicationStatus !== 'quarantined' && q.publicationStatus !== 'disabled',
        q.id,
      );
    }
    const diagnostics = questionDiagnostics(q, term);
    assert.deepEqual(diagnostics, questionDiagnostics(before.questions[i], term), q.id);
    if (!diagnostics.length) publishable++;
  }
  assert.deepEqual(snapshot(book), snapshot(before));
  const stock = {};
  const initialGaps = term.startsWith('7') ? before.questions.filter((q) => !q.difficultyReason) : [];
  for (const [purpose, checkStage] of [
    ['check', 'immediate'],
    ['check', 'delayed'],
    ['review', 'any'],
  ]) {
    const request = {
      year: '2026',
      purpose,
      checkStage,
      maxLevel: 4,
      includeAdapted: true,
      repeatPolicy: 'new-only',
      quotaRows: [
        {
          term,
          methodIds: book.methods.filter((m) => m.enabled !== false).map((m) => m.id),
          chapterIds: book.chapters.map((c) => c.id),
          version: term === '6a' ? 'enhanced' : 'mixed',
          count: 1,
        },
      ],
    };
    const inventory = (terms) => {
      const {
        rows: [r],
      } = quotaPreview(terms, request, profile);
      assert.equal(r.teachingGaps.length + r.prerequisiteGaps.length, 0);
      return { ids: r.eligible.map((q) => q.id), capacity: r.available };
    };
    const result = inventory(content.terms);
    assert.deepEqual(result, inventory(old.terms));
    const eligible = new Set(result.ids);
    stock[checkStage] = {
      capacity: result.capacity,
      formerlyMissing: initialGaps.filter((q) => eligible.has(q.id)).length,
    };
  }
  console.log(JSON.stringify({ term, fields: fields[term], publishable, stock }));
}
