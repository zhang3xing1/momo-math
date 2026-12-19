import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { profileStore } from '../flow-store.mjs';
import { profileBank } from '../integrated-bank.mjs';
import { learningAction, learningMap } from '../learning-domain.mjs';
import { gameLevels } from '../public/game/levels.js';

test('示范档案沿用题库默认设置，讲过圆与扇形后可直接探索整章', t => {
  const root = mkdtempSync(join(tmpdir(), 'momo-family-demo-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dataDir = join(root, 'demo');
  const script = fileURLToPath(new URL('../scripts/seed-learning.mjs', import.meta.url));
  const summary = JSON.parse(execFileSync(process.execPath, [script], {
    env: { ...process.env, MOMO_DEMO: '1', DATA_DIR: dataDir }, encoding: 'utf8',
  }));
  assert.deepEqual(summary['6b:6'], { methods: 25, questions: 51 });
  const { id } = JSON.parse(readFileSync(join(dataDir, 'demo-entry.json'), 'utf8'));
  assert.equal(existsSync(join(dataDir, 'bank', `${id}.json`)), false);
  const profile = profileStore(dataDir).read(id);
  const bank = profileBank(dataDir, profile);
  const { revision, history } = bank.read();
  assert.equal(revision, 0);
  assert.deepEqual(history, []);

  const { levels } = gameLevels(learningMap(profile, bank));
  assert.deepEqual([...new Set(levels.filter(level => level.open).map(level => level.term))].sort(),
    ['6a', '6b', '7a', '7b', '8a', '8b']);
  const circles = levels.filter(level => level.chapterKey === '6b-6');
  assert.equal(circles.length, 25);
  assert.equal(circles.reduce((total, level) => total + level.total, 0), 51);
  assert.ok(circles.every(level => level.taught && level.open && level.phase === 'idle'));
  const visible = circles.filter(level => level.pos >= 315 && level.pos <= 321);
  assert.equal(visible.length, 7);
  for (const level of visible) {
    assert.equal(level.total, 2, level.title);
    const id = level.questions[0].id;
    const { question } = learningAction(profile, bank, { action: 'open', id, revision: profile.revision });
    assert.equal(question.id, id);
    assert.ok(question.prompt);
  }
});
