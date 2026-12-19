import assert from 'node:assert/strict';
import test from 'node:test';
import { gameLevels } from '../public/game/levels.js';

function method(id, statuses, extra) {
  return { id, term: '7a', chapter: 10, chapterTitle: '整式加减', taught: true,
    questions: statuses.map((status, index) => ({ id: `${id}-${index}`, status })), ...extra };
}

test('章节只计可练方法，点亮按方法去重，橙旗按题统计', () => {
  const map = { methods: [method('untaught', ['learned', 'retry'], { taught: false }), method('closed', []),
    method('new', ['new']), method('retry', ['retry', 'retry']), method('mixed', ['learned', 'retry']),
    method('done', ['learned', 'learned']), method('other', ['new'], { term: '7b' })] };
  const { chapters, levels } = gameLevels(map);
  assert.deepEqual(chapters.map(c => [c.key, c.methodCount, c.openMethods, c.litMethods, c.retryQuestions]),
    [['7a-10', 6, 4, 2, 3], ['7b-10', 1, 1, 0, 0]]);
  assert.equal(levels[3].phase, 'progress');
  assert.equal(levels[3].learned, 0);
});

test('留下的题学会后点亮一次，关闭和重开可练范围会同步章节统计与上一次位置', () => {
  const row = method('m', ['retry', 'retry']);
  const map = { methods: [row], lastId: 'm-0' };
  const stats = () => {
    const { chapters: [chapter], focusId } = gameLevels(map);
    return [chapter.openMethods, chapter.litMethods, chapter.retryQuestions, focusId];
  };
  assert.deepEqual(stats(), [1, 0, 2, '7a:m']);
  row.questions[0].status = 'learned';
  assert.deepEqual(stats(), [1, 1, 1, '7a:m']);
  row.questions[1].status = 'learned';
  assert.deepEqual(stats(), [1, 1, 0, '7a:m']);
  row.taught = false;
  assert.deepEqual(stats(), [0, 0, 0, null]);
  row.taught = true;
  assert.deepEqual(stats(), [1, 1, 0, '7a:m']);
});
