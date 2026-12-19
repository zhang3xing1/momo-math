import assert from 'node:assert/strict';
import test from 'node:test';
import { loadCatalog } from '../bank-admin/catalog.mjs';
import { content } from '../flow-domain.mjs';
import { learningAction, learningMap } from '../learning-domain.mjs';
import { exposureHistory, questionSeen, quotaPreview } from '../public/flow-selection.js';
import { taughtProfile } from './teaching-fixture.mjs';
import { teachingChapters } from '../public/flow-route.js';
import { gameLevels, nextLevelId } from '../public/game/levels.js';
import { inWater, layoutWorld, standSpot } from '../public/game/scene-layout.js';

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

test('方块地图使用教学顺序和稳定方法标识，已讲范围不会改变关卡编号或位置', () => {
  const bank = bankFor(...catalog.questions.map(q => q.id));
  const profile = profileFor();
  const { levels, chapters } = gameLevels(learningMap(profile, bank));
  const empty = gameLevels(learningMap({ taught: {} }, bank));
  const expected = teachingChapters(content).flatMap(({ term, chapter }) => content.terms[term].methods
    .filter(m => m.chapter === chapter).map(m => `${term}:${m.id}`));
  assert.equal(chapters.length, 26);
  assert.equal(levels.length, 1372);
  assert.deepEqual(levels.map(l => l.id), expected);
  assert.deepEqual(empty.levels.map(l => l.id), expected);
  assert.deepEqual(chapters.slice(0, content.teachingRoute.length).map(c => c.methodCount), [11, 14, 19, 36, 32, 42, 57]);
  assert.ok(levels.every((level, i) => level.inTeachingRoute === (i < 211)));
  assert.equal(levels.filter(l => l.inTeachingRoute && l.extension).length, 64);
  assert.equal(levels[182].id, '7b:15-29');
  assert.equal(levels[183].id, '7b:15-30');
  assert.ok(empty.levels.every(l => !l.open && !l.total && l.phase === 'closed'));
  assert.equal(empty.focusId, null);
  assert.equal(empty.recommendedId, null);
  const ids = levels.flatMap(l => l.questions.map(q => q.id));
  assert.equal(new Set(ids).size, ids.length);
  const questions = new Map(catalog.questions.map(q => [q.id, q]));
  assert.ok(ids.every(id => questions.get(id).role === 'practice' && questions.get(id).allowed.family));
  assert.ok(levels[31].total > 3);
  assert.equal(levels[31].id, '7a:10-07');
  assert.ok(!ids.includes('7a-normal-pdf15-q5'));
  const world = layoutWorld(chapters, levels);
  const positions = world => world.levels.map(({ id, gx, gz }) => [id, gx, gz]);
  assert.deepEqual(positions(world), positions(layoutWorld(empty.chapters, empty.levels)));
  for (const [index, level] of world.levels.entries()) {
    assert.equal(level.pos, index + 1);
    assert.ok(!inWater(level.gx, level.gz));
    const spot = standSpot(level, world.levels);
    assert.ok(spot && !inWater(spot.gx, spot.gz));
    assert.ok(world.levels.slice(0, index).every(other => Math.hypot(other.gx - level.gx, other.gz - level.gz) > 5));
  }
});

test('自由探索可从路线外的上一次题目继续，指南针只推荐已讲且开放的主线方法', () => {
  const profile = profileFor();
  const bank = bankFor(ratio, '7a-normal-pdf15-q1');
  const map = learningAction(profile, bank, { id: ratio, action: 'open', revision: profile.revision }).map;
  const original = structuredClone(map);
  const data = gameLevels(map);
  assert.deepEqual(map, original);
  assert.equal(data.focusId, `6b:${record(ratio).methodId}`);
  assert.equal(data.recommendedId, '7a:10-07');
  assert.deepEqual(data.levels.filter(l => l.recommended).map(l => l.id), [data.recommendedId]);
  assert.equal(nextLevelId(data, data.focusId), null);
  bank.read().items[ratio].family = false;
  assert.equal(gameLevels(learningMap(profile, bank)).focusId, data.recommendedId);
  bank.read().items[ratio].family = true;
  bank.read().items['7a-normal-pdf15-q1'].family = false;
  const free = gameLevels(learningMap(profile, bank));
  assert.equal(free.focusId, data.focusId);
  assert.equal(free.recommendedId, null);
});

test('指南针先引导点亮方法，再回看未学完的题。下一关只沿教学顺序向前定位', () => {
  const method = (id, statuses, extra = {}) => ({
    term: '6b', chapter: 9, id, inTeachingRoute: true, taught: true, extension: false,
    questions: statuses.map((status, i) => ({ id: `${id}-${i}`, status })), ...extra,
  });
  const first = method('first', ['retry', 'new']);
  const second = method('second', ['new', 'new'], { term: '7a', chapter: 10 });
  const map = { methods: [first, method('extra', ['new'], { extension: true }),
    method('closed', ['new'], { taught: false }), method('empty', []), method('done', ['learned']),
    second, method('other', ['new'], { term: '6a', chapter: 1, inTeachingRoute: false })] };
  const initial = gameLevels(map);
  assert.equal(initial.recommendedId, '6b:first');
  assert.equal(nextLevelId(initial, '6b:first'), '7a:second');
  assert.equal(nextLevelId(initial, '7a:second'), null);
  assert.equal(nextLevelId(initial, 'unknown'), null);
  first.questions[1].status = 'learned';
  const advanced = gameLevels(map);
  assert.equal(advanced.recommendedId, '7a:second');
  assert.equal(advanced.focusId, '7a:second');
  assert.equal(advanced.levels[0].retry, 1);
  second.questions[0].status = 'learned';
  const ahead = gameLevels({ methods: [first, second, method('third', ['new'])] });
  assert.equal(ahead.recommendedId, '6b:third');
  assert.equal(nextLevelId(ahead, '6b:first'), ahead.recommendedId);
  const partial = gameLevels(map);
  assert.equal(partial.recommendedId, '6b:first');
  assert.equal(nextLevelId(partial, '7a:second'), null);
  assert.equal(nextLevelId(partial, '6b:first'), '7a:second');
  first.questions[0].status = second.questions[1].status = 'learned';
  const done = gameLevels(map);
  assert.equal(done.recommendedId, null);
  assert.ok(done.levels.every(l => l.recommended === false));
  assert.equal(done.focusId, '6b:first');
  assert.equal(nextLevelId(done, '6b:first'), null);
});

test('只对主方法计数，留题、突破、复习和范围调整均与档案一致', () => {
  const id = '7a-normal-pdf7-q9';
  const bank = bankFor(id, '7a-normal-pdf9-q1', '7a-normal-pdf9-q5');
  const profile = profileFor();
  const read = () => gameLevels(learningMap(profile, bank));
  const act = action => gameLevels(learningAction(profile, bank, { id, action, revision: profile.revision }).map);
  const summary = data => data.levels.slice(27, 29).map(l => [l.phase, l.learned, l.retry, l.total]);
  const idle = ['idle', 0, 0, 1];
  const untouched = structuredClone(profile);
  assert.deepEqual(summary(read()), [idle, ['idle', 0, 0, 2]]);
  assert.deepEqual(profile, untouched);
  assert.equal(act('open').focusId, '7a:10-05');
  assert.deepEqual(summary(act('leave')), [idle, ['progress', 0, 1, 2]]);
  assert.deepEqual(summary(act('learn')), [idle, ['progress', 1, 0, 2]]);
  assert.deepEqual(summary(act('learn')), [idle, ['progress', 1, 0, 2]]);
  assert.equal(read().levels[28].questions.filter(q => q.breakthrough).length, 1);
  bank.read().items['7a-normal-pdf9-q5'].family = false;
  assert.deepEqual(summary(read()), [idle, ['done', 1, 0, 1]]);
  bank.read().items[id].family = false;
  assert.deepEqual(summary(read()), [idle, ['closed', 0, 0, 0]]);
  assert.equal(read().focusId, '7a:10-04');
  bank.read().items[id].family = true;
  assert.equal(read().levels[28].lastId, id);
  assert.deepEqual(summary(read()), [idle, ['done', 1, 0, 1]]);
});

test('默认和拓展宝箱一起计入章节，最后一道橙旗题学会时同时突破和获章', () => {
  const profile = profileFor();
  const first = '7a-normal-pdf7-q9', second = '7a-normal-pdf9-q5', extra = '7a-normal-pdf13-q2';
  const next = '7a-normal-pdf32-q6';
  const bank = bankFor(first, second, extra, next);
  const act = (id, action) => learningAction(profile, bank, { id, action, revision: profile.revision });
  const initial = learningMap(profile, bank);
  const boxes = initial.methods.filter(method => method.chapter === 10 && method.questions.length);
  assert.deepEqual(boxes.map(method => [method.extension, method.questions.length]), [[false, 2], [true, 1]]);
  for (const result of [act(first, 'learn'), act(extra, 'leave'), act(second, 'learn'), act(extra, 'open')]) {
    assert.deepEqual(result.map.medals, []);
    assert.ok(!Object.hasOwn(result, 'newMedal'));
  }
  const earned = act(extra, 'learn');
  assert.equal(earned.breakthrough, true);
  const medal = { term: '7a', chapter: 10, earnedAt: new Date(earned.newMedal.earnedAt).toISOString() };
  assert.deepEqual(earned.newMedal, medal);
  assert.deepEqual(earned.map.medals, [medal]);
  assert.deepEqual(learningMap(profile, bank), earned.map);

  const another = act(next, 'learn');
  assert.deepEqual(another.newMedal, { term: '7a', chapter: 11, earnedAt: another.newMedal.earnedAt });
  assert.deepEqual(another.map.medals, [medal, another.newMedal]);
  assert.deepEqual(earned.map.medals, [medal]);
  for (const result of [act(extra, 'leave'), act(extra, 'learn'), act(first, 'learn')]) {
    assert.ok(!Object.hasOwn(result, 'newMedal'));
    assert.deepEqual(result.map.medals, another.map.medals);
  }
});

test('旧档全学会不补发，跨册新学会的题只颁发主方法所在章节的勋章', () => {
  const profile = profileFor();
  const crossTerm = '7a-enhanced-pdf6-q4';
  const bank = bankFor(ratio, crossTerm);
  profile.learning = { lastId: ratio, items: { [ratio]: { status: 'learned', breakthrough: false } } };
  const before = structuredClone(profile);
  assert.deepEqual(learningMap(profile, bank).medals, []);
  assert.deepEqual(profile, before);
  for (const action of ['open', 'learn']) {
    const review = learningAction(profile, bank, { id: ratio, action, revision: profile.revision });
    assert.ok(!Object.hasOwn(review, 'newMedal'));
    assert.deepEqual(review.map.medals, []);
  }
  const result = learningAction(profile, bank, { id: crossTerm, action: 'learn', revision: profile.revision });
  assert.deepEqual(result.newMedal, { term: '6a', chapter: 2, earnedAt: result.newMedal.earnedAt });
  assert.deepEqual(result.map.medals, [result.newMedal]);
  assert.deepEqual(profile.learning.items[ratio], before.learning.items[ratio]);
  assert.deepEqual(learningMap(profile, bankFor()).medals, [result.newMedal]);

  const other = profileFor();
  other.learning = { lastId: crossTerm };
  const single = learningAction(other, bankFor(crossTerm), { id: crossTerm, action: 'learn', revision: other.revision });
  assert.deepEqual(single.map.medals, [single.newMedal]);
  assert.equal(other.learning.items[crossTerm].status, 'learned');
});

test('教学路线优先且无重复，其他章节沿教材顺序保留，显式空路线不回退', () => {
  const fixture = {
    teachingRoute: [{ term: '7a', chapter: 10 }, { term: '6b', chapter: 9 },
      { term: '7a', chapter: 10 }, { term: '8a', chapter: 19 }, { term: '6b', chapter: 99 }],
    terms: {
      '6b': { chapterOrder: [8, 9, 5], chapters: [
        { id: 5, title: '比与比例' }, { id: 9, title: '二元一次方程组' }, { id: 8, title: '圆柱和圆锥' },
      ] },
      '7a': { chapterOrder: [11, 10], chapters: [{ id: 10, title: '整式加减' }, { id: 11, title: '整式乘除' }] },
      '8a': { hidden: true, chapters: [{ id: 19, title: '实数' }] },
    },
  };
  const original = structuredClone(fixture);
  assert.deepEqual(teachingChapters(fixture).map(({ term, chapter, inTeachingRoute }) =>
    [term, chapter, inTeachingRoute]), [
    ['7a', 10, true], ['6b', 9, true], ['6b', 8, false], ['6b', 5, false], ['7a', 11, false],
  ]);
  assert.deepEqual(fixture, original);
  assert.ok(teachingChapters({ ...fixture, teachingRoute: [] }).every(chapter => !chapter.inTeachingRoute));
});

test('学习与成长共用教学章节和方法顺序，跨册来源与原有进度不变', () => {
  const profile = profileFor();
  profile.learning = { lastId: ratio, items: { [ratio]: { status: 'retry', breakthrough: false } } };
  const original = structuredClone(profile);
  const map = learningMap(profile, bankFor(ratio, '7a-normal-pdf15-q1'));
  const keys = [...new Set(map.methods.map(method => `${method.term}:${method.chapter}`))];
  const chapters = teachingChapters(content);
  assert.deepEqual(keys, chapters.map(chapter => `${chapter.term}:${chapter.chapter}`));
  assert.deepEqual(keys.slice(0, content.teachingRoute.length), content.teachingRoute.map(chapter =>
    `${chapter.term}:${chapter.chapter}`));
  assert.equal(map.methods.length, catalog.methods.length);
  for (const chapter of chapters) {
    const selected = map.methods.filter(method => method.term === chapter.term && method.chapter === chapter.chapter);
    assert.deepEqual(selected.map(method => method.id), content.terms[chapter.term].methods
      .filter(method => method.chapter === chapter.chapter).map(method => method.id));
    assert.ok(selected.every(method => method.inTeachingRoute === chapter.inTeachingRoute));
  }
  assert.equal(map.lastId, ratio);
  assert.equal(list(map).find(question => question.id === ratio).status, 'retry');
  assert.deepEqual(profile, original);
});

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
