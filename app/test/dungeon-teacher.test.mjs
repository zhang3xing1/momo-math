import { test } from 'node:test';
import assert from 'node:assert/strict';
import { teacherPanel, teacherSummary, exerciseSheet } from '../public/dungeon-teacher.js';
import { dungeonView } from '../dungeon-domain.mjs';

const pic = 'data:image/png;base64,iVBORw0KGgo=';
const answer = 'data:image/webp;base64,UklGRg==';

test('教师备课按专题查看两道练习的记录，课堂只含题目，不含个人信息和答案', () => {
  const dungeon = dungeonView({}, 'teacher');
  const stage = dungeon.stages[2];
  stage.tasks[1].status = 'retry';
  stage.tasks[1].help = ['看过提示', '看过例题'];
  stage.tasks[2].status = 'learned';
  const state = {
    name: '学生甲<姓名>', dungeon, selected: 3, index: 0,
    question: { id: '3-17', pic, answer, check: '此处为关键步骤', trap: '备课易错点', first: '先问孩子第一步' },
  };
  const prep = teacherPanel(state);
  assert.equal(prep.match(/data-topic=/g).length, 12);
  assert.match(prep, /学生甲&lt;姓名&gt;/);
  assert.match(prep, /看过提示、看过例题/);
  assert.match(prep, /备课易错点/);
  assert.ok(prep.includes(answer));
  const projection = teacherPanel({ ...state, project: true });
  assert.ok(projection.includes(pic));
  assert.ok(!projection.includes(answer));
  assert.equal(projection.match(/<img /g).length, 1);
  assert.doesNotMatch(projection, /学生甲|关键步骤|看过提示|易错点|本次练习|本章已讲完|自评|先问孩子/);
  assert.equal(teacherSummary(null), '');
  assert.ok(teacherSummary(dungeon).includes('已学会 <b>1 / 24</b>'));
  stage.tasks[1].status = 'learned';
  assert.ok(teacherSummary(dungeon).includes('已点亮 <b>1 / 12</b>'));
});

test('打印仅接受所选专题的跟练与挑战题，拒绝错题、缺题和无效图像', () => {
  const { stages } = dungeonView({}, 'teacher');
  for (const stage of stages) {
    const tasks = stage.tasks.slice(1).map(({ id }) => ({ id, pic, answer, check: '答案' }));
    const html = exerciseSheet(stage, tasks);
    assert.equal(html.match(/<article>/g).length, 2);
    assert.equal(html.match(/<img /g).length, 2);
    assert.ok(html.includes(stage.title));
    assert.ok(!html.includes(answer));
    assert.doesNotMatch(html, /答案/);
    assert.throws(() => exerciseSheet(stage, [tasks[0]]));
    assert.throws(() => exerciseSheet(stage, [tasks[1], tasks[0]]));
    assert.throws(() => exerciseSheet(stage, [tasks[0], { ...tasks[1], pic: '' }]));
  }
});
