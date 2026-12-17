import assert from 'node:assert/strict';
import test from 'node:test';
import { loadCatalog } from '../bank-admin/catalog.mjs';
import { content } from '../flow-domain.mjs';
import { learningAction, learningMap } from '../learning-domain.mjs';
import { exposureHistory, questionSeen, quotaPreview } from '../public/flow-selection.js';
import { taughtProfile } from './teaching-fixture.mjs';

const catalog = loadCatalog(content);
const ratio = 'BX-ratio-value-2';
const companion = 'S6-6b-normal-6-1';
const lesson = '01-a';
const challenge = '7b-enhanced-pdf109-q27(3)';
const list = map => map.methods.flatMap(method => method.questions);
const record = id => catalog.questions.find(row => row.id === id);
const profileFor = () => ({ name: '小禾', revision: 1, ...taughtProfile(content.terms) });
function bankFor(...ids) {
  const items = Object.fromEntries(ids.map(id => [id, { family: true }]));
  return { catalog, read: () => ({ items }) };
}

test('六册仅按主方法归类，已讲内容跨学年合并，读取不改档案也不透露答案', () => {
  const profile = profileFor();
  profile.taught['2024:6a'] = profile.taught['2026:6a'];
  profile.taught['2026:6a'] = [];
  const original = structuredClone(profile);
  const crossTerm = '7a-enhanced-pdf6-q4';
  const map = learningMap(profile, bankFor(crossTerm));
  assert.deepEqual(new Set(map.methods.map(method => method.term)), new Set(['6a', '6b', '7a', '7b', '8a', '8b']));
  const primary = map.methods.find(method => method.term === '6a' && method.id === '2-10');
  assert.equal(primary.taught, true);
  assert.ok(primary.chapterTitle && Number.isInteger(primary.chapter));
  assert.deepEqual(primary.questions, [{ id: crossTerm, status: 'new', breakthrough: false }]);
  assert.deepEqual(list(map), primary.questions);
  assert.deepEqual(profile, original);
  profile.taught['2024:6a'] = profile.taught['2024:6a'].filter(id => id !== '2-01');
  assert.deepEqual(list(learningMap(profile, bankFor(crossTerm))), []);
});

test('同一学年的方法与修订必须匹配，跨册额外方法和递归先修缺一不可', () => {
  const profile = profileFor();
  const dependency = '14-rotation-angle-cases';
  const bank = bankFor(challenge);
  const count = () => list(learningMap(profile, bank)).length;
  const current = profile.taughtRevisions['2026:7a'][dependency];
  profile.taughtRevisions['2026:7a'][dependency] = 'old';
  profile.taughtRevisions['2024:7a'] = { [dependency]: current };
  assert.equal(count(), 0);
  assert.throws(() => learningAction(profile, bank, { id: challenge, revision: 1, action: 'open' }), { status: 409 });
  profile.taught['2024:7a'] = [dependency];
  assert.equal(count(), 1);
  profile.taught['2026:7b'] = profile.taught['2026:7b'].filter(id => id !== '16-perpendicular-angle-chain');
  assert.equal(count(), 0);
  profile.taught['2026:7b'].push('16-perpendicular-angle-chain');
  const primary = content.terms['7b'].methods.find(method => method.id === '18-triangle-angle-sum');
  const indirect = primary.prerequisiteRefs.find(ref => !record(challenge).requiredMethods.some(required =>
    required.term === ref.term && required.id === ref.id));
  assert.ok(indirect);
  const key = `2026:${indirect.term}`;
  profile.taught[key] = profile.taught[key].filter(id => id !== indirect.id);
  assert.equal(count(), 0);
});

test('家庭开关不能越过准入，关闭会撤下续玩入口，恢复后仍可突破且不重复计数', () => {
  const profile = profileFor();
  profile.results = { paper: { score: 70 } };
  const blocked = catalog.questions.find(row => row.role === 'practice' && !row.eligible);
  const bank = bankFor(ratio, lesson, blocked.id);
  const act = action => learningAction(profile, bank, { id: ratio, revision: profile.revision, action });
  assert.deepEqual(list(learningMap(profile, bank)).map(row => row.id), [ratio]);
  const opened = act('open');
  assert.equal(opened.map.revision, 2);
  assert.equal(opened.map.lastId, ratio);
  assert.equal(list(opened.map)[0].status, 'new');
  const exposures = structuredClone(profile.exposures);
  assert.equal(list(act('leave').map)[0].status, 'retry');
  assert.equal(act('leave').breakthrough, false);
  bank.read().items[ratio].family = false;
  const before = structuredClone(profile);
  assert.equal(learningMap(profile, bank).lastId, null);
  assert.deepEqual(list(learningMap(profile, bank)), []);
  for (const id of [blocked.id, lesson, ratio, 'not-in-bank']) {
    assert.throws(() => learningAction(profile, bank, { id, revision: profile.revision, action: 'learn' }), { status: 409 });
  }
  assert.deepEqual(profile, before);
  bank.read().items[ratio].family = true;
  profile.taught['2027:6b'] = profile.taught['2026:6b'];
  profile.taught['2026:6b'] = [];
  assert.equal(list(act('open').map)[0].status, 'retry');
  assert.equal(act('learn').breakthrough, true);
  assert.equal(act('learn').breakthrough, false);
  assert.deepEqual(list(act('leave').map), [{ id: ratio, status: 'retry', breakthrough: true }]);
  assert.equal(act('learn').breakthrough, false);
  assert.deepEqual(list(learningMap(profile, bank)), [{ id: ratio, status: 'learned', breakthrough: true }]);
  assert.deepEqual(profile.exposures, exposures);
  assert.deepEqual(profile.results, { paper: { score: 70 } });
  assert.deepEqual(profile.papers, []);
  assert.equal(list(learningMap(profileFor(), bank))[0].status, 'new');
});

test('严格校验操作和档案版本，冲突与格式错误均无副作用', () => {
  const profile = profileFor();
  const bank = bankFor(ratio);
  const original = structuredClone(profile);
  const command = { id: ratio, action: 'open', revision: profile.revision };
  for (const invalid of [null, {}, { ...command, action: 'reset' }, { ...command, results: {} },
    ...[undefined, null, '1', -1, 0.5, NaN, Infinity].map(revision => ({ ...command, revision }))]) {
    assert.throws(() => learningAction(profile, bank, invalid), { status: 400 });
  }
  assert.throws(() => learningAction(profile, bank, { ...command, revision: 0 }), { status: 409 });
  assert.deepEqual(profile, original);
  learningAction(profile, bank, command);
  const saved = structuredClone(profile);
  assert.throws(() => learningAction(profile, bank, command), { status: 409 });
  assert.deepEqual(profile, saved);
});

test('例题优先使用准入教学题，登记接触，缺例题时只回看已会且仍开启的同方法练习', () => {
  const profile = profileFor();
  const bank = bankFor(ratio, companion);
  const act = (id, action) => learningAction(profile, bank, { id, action, revision: profile.revision });
  const { question } = act(ratio, 'open');
  assert.deepEqual(Object.keys(question).sort(), ['answer', 'diagram', 'example', 'hint', 'id', 'prompt', 'steps']);
  assert.deepEqual(Object.keys(question.example).sort(), ['answer', 'diagram', 'prompt', 'steps']);
  assert.equal(question.example.prompt, record(lesson).prompt);
  const sources = content.terms['6b'].questions;
  const history = exposureHistory(profile, sources);
  const seen = id => questionSeen(history, sources.find(row => row.id === id));
  assert.ok(seen(ratio) && seen(lesson) && !seen(companion));
  profile.bankPolicy = { classroomOff: [lesson] };
  assert.equal(act(ratio, 'open').question.example, null);
  assert.equal(act(companion, 'learn').breakthrough, false);
  assert.equal(act(ratio, 'open').question.example.prompt, record(companion).prompt);
  bank.read().items[companion].family = false;
  assert.equal(act(ratio, 'open').question.example, null);
});

test('真题图与解法按需返回，打开后原组卷不再视为新题', () => {
  const profile = profileFor();
  const bank = bankFor(challenge);
  const options = { year: '2026', purpose: 'check', maxLevel: 4, quotaRows: [{
    term: '7b', chapterIds: [17], methodIds: [record(challenge).methodId], count: 1, version: 'enhanced',
  }] };
  assert.equal(quotaPreview(content.terms, options, profile).canGenerate, true);
  const { question } = learningAction(profile, bank, { id: challenge, action: 'open', revision: 1 });
  assert.match(question.diagram, /^data:image\//);
  assert.equal(question.prompt, record(challenge).prompt);
  assert.ok(question.hint.trim());
  assert.deepEqual(question.steps, record(challenge).steps);
  assert.equal(question.answer, record(challenge).answer);
  assert.equal(quotaPreview(content.terms, options, profile).canGenerate, false);
});

test('地图不读取惰性题图，打开时校验失败不写入续玩、进度或接触', () => {
  const profile = profileFor();
  const before = structuredClone(profile);
  const bank = bankFor(challenge);
  let reads = 0;
  const broken = Object.create(record(challenge), {
    diagram: { get() { reads++; this.eligible = false; return null; } },
  });
  bank.catalog = { ...catalog, questions: [broken] };
  assert.equal(list(learningMap(profile, bank)).length, 1);
  assert.equal(reads, 0);
  assert.throws(() => learningAction(profile, bank, { id: challenge, action: 'open', revision: 1 }), { status: 409 });
  assert.equal(reads, 1);
  assert.deepEqual(profile, before);
  assert.deepEqual(list(learningMap(profile, bank)), []);
});
