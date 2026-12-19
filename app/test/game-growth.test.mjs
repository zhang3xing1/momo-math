import assert from 'node:assert/strict';
import test from 'node:test';
import { loadCatalog } from '../bank-admin/catalog.mjs';
import { content } from '../flow-domain.mjs';
import { learningAction, learningMap } from '../learning-domain.mjs';
import { gameLevels } from '../public/game/levels.js';
import { growthCollection } from '../public/game/growth.js';
import { learningPanel } from '../public/teacher-learning.js';
import { taughtProfile } from './teaching-fixture.mjs';

test('成长收藏沿用地图顺序和题号，只留橙旗的方法不点亮，未开放和未自评的题不入收藏', () => {
  const { levels } = gameLevels({ lastId: 'hard', methods: [
    { term: '7a', chapter: 10, id: 'a', taught: true, questions: [
      { id: 'first', status: 'new' }, { id: 'normal', status: 'learned' },
      { id: 'hard', status: 'learned', breakthrough: true },
    ] },
    { term: '6a', chapter: 1, id: 'a', taught: true, questions: [
      { id: 'retry', status: 'retry', breakthrough: true },
    ] },
    { term: '8a', chapter: 20, id: 'closed', taught: false, questions: [{ id: 'closed', status: 'learned' }] },
    { term: '8b', chapter: 23, id: 'new', taught: true, questions: [{ id: 'new', status: 'new' }] },
  ] });
  const original = structuredClone(levels);
  const { groups, ...totals } = growthCollection(levels);
  assert.deepEqual(totals, { lit: 1, learned: 2, retry: 1, breakthroughs: 1 });
  assert.deepEqual(groups.map(group => group.level.id), ['7a:a', '6a:a']);
  assert.deepEqual(groups[0].learned.map(item => item.number), [2, 3]);
  assert.deepEqual(groups[0].breakthroughs, [{ id: 'hard', number: 3, last: true, hard: true }]);
  assert.deepEqual(groups[1].retry, [{ id: 'retry', number: 1, last: false, hard: false }]);
  assert.deepEqual(groups[1].breakthroughs, []);
  assert.deepEqual(levels, original);
});

test('跨册自评、复习和家庭开关变动后，游戏成长、宝箱与教师概览一致', () => {
  const profile = { name: '小禾', revision: 1, ...taughtProfile(content.terms) };
  const chest = '7a-normal-pdf15-q1', other = 'BX-ratio-value-2';
  const items = { [chest]: { family: true }, [other]: { family: true } };
  const bank = { catalog: loadCatalog(content), read: () => ({ items }) };
  const act = (id, action) => learningAction(profile, bank, { id, action, revision: profile.revision });
  function check(lit, learned, retry, breakthroughs) {
    const map = learningMap(profile, bank);
    const { groups, ...totals } = growthCollection(gameLevels(map).levels);
    assert.deepEqual(totals, { lit, learned, retry, breakthroughs });
    const teacher = learningPanel(map);
    assert.ok(teacher.includes(`我学会了 <b>${learned}</b>`));
    assert.ok(teacher.includes(`再次探索 <b>${retry}</b>`));
    assert.ok(teacher.includes(`再次探索后学会 <b>${breakthroughs}</b>`));
    return groups;
  }
  assert.deepEqual(check(0, 0, 0, 0), []);
  act(other, 'learn');
  check(1, 1, 0, 0);
  act(chest, 'leave');
  const left = check(1, 1, 1, 0);
  assert.deepEqual(left.map(group => group.level.term), ['7a', '6b']);
  assert.equal(left[0].level.pos, 32);
  assert.equal(left[0].level.phase, 'progress');
  assert.equal(left[0].retry[0].last, true);
  act(chest, 'open');
  assert.equal(act(chest, 'learn').breakthrough, true);
  const completed = check(2, 2, 0, 1);
  assert.equal(completed[0].level.phase, 'done');
  assert.equal(completed[0].breakthroughs[0].last, true);
  assert.equal(act(chest, 'learn').breakthrough, false);
  assert.deepEqual(check(2, 2, 0, 1), completed);
  items[chest].family = false;
  assert.equal(check(1, 1, 0, 0)[0].learned[0].id, other);
  items[chest].family = true;
  assert.deepEqual(check(2, 2, 0, 1), completed);
});
