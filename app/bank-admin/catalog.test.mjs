import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadCatalog } from './catalog.mjs';

const catalog = loadCatalog();
const { questions } = catalog;
const byId = new Map(questions.map(question => [question.id, question]));
const route = catalog.methods.filter(method => method.term === '7a' && method.chapter === 10 && method.defaultInRoute);
const practice = questions.filter(question => question.term === '7a' && question.role === 'practice'
  && route.some(method => method.id === question.methodId));
const counts = items => [items.length, ...['candidate', 'eligible', 'phase'].map(
  field => items.filter(item => item[field]).length,
)];

test('六册库存保留所有角色、拓展方法和跨册主方法，不按关联重复收录', () => {
  assert.ok(catalog.version);
  assert.deepEqual(catalog.terms.map(book => book.id), ['6a', '6b', '7a', '7b', '8a', '8b']);
  assert.deepEqual(catalog.terms.map(book => questions.filter(question => question.term === book.id).length),
    [369, 327, 2243, 2213, 2320, 2558]);
  assert.deepEqual([catalog.chapters.length, catalog.methods.length, questions.length, byId.size],
    [26, 1372, 10030, 10030]);
  assert.equal(new Set(catalog.methods.map(method => method.term + ':' + method.id)).size, 1372);
  assert.ok(catalog.methods.some(method => method.defaultInRoute === false));
  assert.equal(questions.filter(question => question.role === 'practice').length, 7616);
  assert.deepEqual([...new Set(questions.map(question => question.role))].sort(),
    ['delayed', 'diagnostic', 'practice', 'teach', 'test']);
  assert.ok(questions.every(question => Number.isInteger(question.chapter) && Number.isInteger(question.methodChapter)));
  assert.equal(byId.get('U082-3').chapter, 4);
  const cross = byId.get('7a-enhanced-pdf71-q30-s1');
  assert.deepEqual([cross.term, cross.chapter, cross.methodId, cross.methodChapter], ['7a', 13, '6a:1-06', 1]);
  assert.deepEqual(cross.requiredMethods[0], { term: '6a', id: '1-06' });
  assert.ok(byId.get('8b-normal-pdf5-q3').requiredMethods.some(ref => ref.term === '6a' && ref.id === '3-02'));
});

test('七上按第 10 章路线主方法取全册练习，跨章保留，关联方法不重复计数', () => {
  assert.deepEqual(route.map(method => method.id), [
    '10-01', '10-02', '10-04', '10-05', '10-06', '10-03',
    '10-07', '10-08', '10-09', '10-10', '10-11', '10-12',
  ]);
  assert.deepEqual(counts(practice), [267, 216, 115, 27]);
  const brackets = practice.filter(question => question.methodId === '10-07');
  assert.deepEqual(counts(brackets), [48, 43, 9, 2]);
  assert.deepEqual(brackets.filter(question => question.phase).map(question => question.id),
    ['7a-normal-pdf15-q1', '7a-normal-pdf17-q4']);
  assert.equal(practice.filter(question => question.chapter !== 10).length, 21);
  const cross = byId.get('7a-normal-pdf48-q9');
  assert.deepEqual([cross.chapter, cross.methodId, cross.eligible, cross.phase], [11, '10-09', true, false]);
  assert.ok(practice.every(question => question.methodChapter === 10 && question.methodIds.includes(question.methodId)));
});

test('10-07 实题区分当前阶段、可开启但未填和禁用图题', () => {
  const current = byId.get('7a-normal-pdf15-q1');
  assert.deepEqual([current.candidate, current.eligible, current.phase], [true, true, true]);
  assert.deepEqual(current.methodIds, ['10-07', '6a:1-06', '10-06']);
  assert.equal(current.source, '七上普通版 · PDF 15 · 书页 9 · 第 1 题');
  assert.equal(current.prompt.match(/D\. /g).length, 1);
  assert.equal(current.answer, 'D');
  assert.match(current.steps[0], /每一项均变号/);

  const unset = byId.get('7a-enhanced-pdf10-q9');
  assert.deepEqual([unset.candidate, unset.eligible, unset.phase], [true, true, false]);
  assert.deepEqual([unset.enabled, unset.currentPhaseEnabled], [null, null]);
  assert.equal(unset.answer, '4b+d。');
  assert.match(unset.source, /七上增强版 · PDF 10/);

  const disabled = byId.get('7a-normal-pdf15-q2');
  assert.deepEqual([disabled.candidate, disabled.eligible, disabled.phase], [true, false, false]);
  assert.equal(disabled.enabled, false);
  assert.match(disabled.reasons.join(), /禁用/);
  assert.match(disabled.diagram, /^data:image\/png;base64,iVBORw0KGgo/);
  assert.match(disabled.prompt, /接力游戏/);
});

test('发布状态未填、阶段标记不全、隔离分别可辨认', () => {
  const missing = byId.get('7a-normal-pdf15-q5');
  assert.equal(missing.publicationStatus, null);
  assert.equal(missing.candidate, false);
  assert.match(missing.reasons.join(), /发布状态未填/);
  const partial = byId.get('7a-enhanced-pdf10-q5');
  assert.deepEqual([partial.enabled, partial.currentPhaseEnabled, partial.eligible, partial.phase],
    [null, true, true, false]);
  const isolated = byId.get('7a-enhanced-pdf13-q27-s2');
  assert.deepEqual([isolated.quarantined, isolated.verified, isolated.candidate, isolated.eligible],
    [true, false, false, false]);
  assert.match(isolated.reasons.join(), /隔离/);
  assert.match(isolated.source, /小问 2/);
  assert.ok(questions.every(question => question.eligible || question.reasons.length));
});

test('保留前问、表格、改编和跨页出处，目录无审核档案和本机路径', () => {
  assert.match(byId.get('7a-enhanced-pdf8-q24-s4').prompt, /前问：.*x=−3/);
  assert.match(byId.get('7a-normal-pdf8-q14-s1').prompt, /日 │ 一 │ 二/);
  assert.match(byId.get('G7-adapted-10-01-3').source, /配套改编.*方法参考.*PDF 7/);
  assert.match(byId.get('7a-enhanced-pdf15-q13').source, /PDF 15、16/);
  assert.match(byId.get('7a-enhanced-pdf71-q30-s3').prompt, /有一列按一定顺序/);
  assert.match(byId.get('7b-enhanced-pdf91-q1').prompt, /A\.14\nB\.16\nC\.18\nD\.20/);
  assert.match(byId.get('8a-enhanced-w03-q21-s1').prompt, /17\.1 │ 292\.41/);
  assert.match(byId.get('8b-23-adapt-normal-midpoint-quadrilateral-proof-teach-f3933963').source,
    /方法参考：八下普通版 · PDF 41/);
  assert.match(byId.get('06-d').diagram, /^data:image\/svg\+xml;base64,/);
  assert.equal(practice.filter(question => question.hasDiagram).length, 38);
  assert.equal(practice.filter(question => question.diagram).length, 38);
  assert.ok(practice.every(question => question.diagram === null || question.diagram.startsWith('data:image/')));
  const forbidden = /\/Users\/|\/home\/|\/output\/|file:\/\/|sourceEvidence|reviewRecord|sourceRefs|\/assets\/|data:image|verification|sourceReviewLedger/i;
  for (const collection of [catalog.terms, catalog.methods, catalog.chapters, questions]) {
    for (const item of collection) assert.doesNotMatch(JSON.stringify(item), forbidden, item.id);
  }
});

test('内存夹具核对重复、缺失和核验矛盾，投影不改写原记录', () => {
  const method = { id: '10-07', chapter: 10, defaultInRoute: true, title: '去括号与添括号' };
  const original = {
    role: 'practice', chapter: 10, methodId: method.id, methodIds: [method.id], level: 1,
    prompt: '化简 −(a−b)。', answer: '−a+b', steps: ['各项变号。'],
    source: { book: 'adapted', term: '7a', kind: 'adapted' }, verified: true,
    verification: { status: 'verified-adapted', mathIndependent: true },
    publicationStatus: 'ready', enabled: true, currentPhaseEnabled: true,
  };
  const records = [
    { ...original, id: 'valid' },
    { ...original, id: 'repeat', duplicateOf: 'valid' },
    { ...original, id: 'missing', steps: [], answer: '', source: null },
    { ...original, id: 'conflict', verification: { ...original.verification, mathIndependent: false } },
    { ...original, id: 'external', externalDiagnostics: [{ message: '/Users/example/review' }] },
  ];
  const before = structuredClone(records);
  const fixture = { version: 'test', terms: { '7a': { methods: [method], questions: records } } };
  const result = loadCatalog(fixture);
  assert.deepEqual(counts(result.questions), [5, 4, 1, 5]);
  assert.equal(result.questions.filter(question => question.phase && question.eligible).length, 1);
  const [valid, repeat, missing, conflict, external] = result.questions;
  assert.equal(valid.phase, true);
  assert.equal(repeat.candidate, false);
  assert.match(repeat.reasons.join(), /重复题.*valid/);
  assert.match(missing.reasons.join(), /答案/);
  assert.match(missing.reasons.join(), /步骤缺失/);
  assert.equal(missing.source, '来源缺失');
  assert.match(conflict.reasons.join(), /数学独立核验未通过/);
  assert.doesNotMatch(JSON.stringify(external), /\/Users\//);
  valid.methodIds.push('extra');
  valid.steps.push('extra');
  assert.deepEqual(records, before);
});

test('跨册可有同名方法，同册方法和全册题号必须唯一', () => {
  const book = (chapter, id) => ({ methods: [{ id: 'shared', chapter }], questions: [{ id, methodId: 'shared' }] });
  const terms = { '6a': book(1, 'first'), '8b': book(26, 'second') };
  assert.deepEqual(loadCatalog({ terms }).questions.map(question => question.methodChapter), [1, 26]);
  assert.throws(() => loadCatalog({ terms: { ...terms, '7a': book(10, 'first') } }), /题号重复.*first/);
  terms['6a'].methods.push({ id: 'shared', chapter: 2 });
  assert.throws(() => loadCatalog({ terms }), /方法.*重复.*6a:shared/);
});

test('索引不调用题图 getter；坏图、缺图、缺题干各自关闭准入，详情不暴露本机路径', () => {
  const reads = [];
  const record = {
    methodId: 'shared', role: 'practice', level: 1, prompt: '题文', answer: '1', steps: ['步骤'],
    source: { book: 'adapted', term: '7a', kind: 'adapted' }, verified: true,
    verification: { status: 'verified-adapted', mathIndependent: true }, publicationStatus: 'ready',
  };
  const records = [
    { ...record, id: 'broken', get diagram() { reads.push(this.id); throw new Error('/Users/example/图'); } },
    { ...record, id: 'missing', studentDiagramAsset: '0'.repeat(64) + '.png' },
    { ...record, id: 'invalid', diagram: 'file:///Users/example/图' },
    { ...record, id: 'corrupt', diagram: 'data:image/png;base64,?!' },
    { ...record, id: 'empty', prompt: '', options: ['A', 'B'] },
    { ...record, id: 'ok' },
  ];
  const fixture = { terms: { '7a': { methods: [{ id: 'shared', chapter: 10 }], questions: records } } };
  const rows = loadCatalog(fixture).questions;
  assert.equal(rows.length, records.length);
  assert.equal(rows[0].hasDiagram, true);
  assert.ok(rows.every(row => !Object.keys(row).includes('diagram')));
  assert.deepEqual(reads, []);
  for (const row of rows.slice(0, -1)) {
    assert.equal(row.eligible, false, row.id);
    assert.deepEqual(row.allowed, { family: false, classroom: false, paper: false });
    assert.equal(row.diagram, null);
    assert.doesNotMatch(JSON.stringify(row), /\/Users\//);
  }
  assert.deepEqual(reads, ['broken']);
  assert.equal(rows.at(-1).eligible, true);
});
