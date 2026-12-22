import assert from 'node:assert/strict';
import test from 'node:test';
import { recommendedStage, nextTask } from '../public/dungeon-learner.js';
import { topicList } from '../public/dungeon-ui.js';
import { dungeonView } from '../dungeon-domain.mjs';

function sample() {
  const d = dungeonView({}, 'teacher');
  return { ...d, enabled: true, assigned: 3, lastId: d.stages[4].tasks[2].id };
}

test('副本按本次练习、上次未完成专题、教学顺序推荐，全部点亮后允许复习', () => {
  const dungeon = sample();
  const [first, , assigned, , last] = dungeon.stages;
  const complete = stage => stage.tasks.slice(1).forEach(task => { task.status = 'learned'; });
  assert.equal(recommendedStage(dungeon), assigned);
  assert.match(topicList(dungeon, 3), /本次练习/);
  complete(assigned);
  assert.doesNotMatch(topicList(dungeon, 3), /本次练习/);
  assert.equal(recommendedStage(dungeon), last);
  complete(last);
  assert.equal(recommendedStage(dungeon), first);
  dungeon.stages.forEach(complete);
  assert.equal(recommendedStage(dungeon), first);
  assert.equal(nextTask(first, dungeon.lastId), first.tasks[1]);
  const topics = topicList(dungeon, 1);
  assert.equal(topics.match(/data-topic=/g).length, 12);
  assert.equal(topics.match(/aria-label="[^"]*已点亮/g).length, 12);
  for (const stage of dungeon.stages) assert.ok(topics.includes(stage.title));
});

test('续练优先上次打开未自评的题，再选未完成题，例题不计入进度', () => {
  const d = sample();
  const stage = d.stages[4];
  const [example, practice, challenge] = stage.tasks;
  assert.equal(nextTask(stage, example.id), practice);
  assert.equal(nextTask(stage, d.lastId), challenge);
  challenge.status = 'retry';
  assert.equal(nextTask(stage, d.lastId), practice);
  practice.status = 'learned';
  assert.equal(nextTask(stage, d.lastId), challenge);
  assert.match(topicList(d, 5), /待重练/);
});
