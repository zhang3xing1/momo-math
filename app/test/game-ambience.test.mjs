import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from '../public/game/vendor/three.module.js';
import { daylight } from '../public/game/daylight.js';
import { makeSparkles } from '../public/game/sparkles.js';
import { buildWorld } from '../public/game/scene-art.js';
import { spawn } from '../public/game/scene-layout.js';

test('草地上的蓝蝶绕花起落，间歇时无需重绘，减少动态时立刻停止', t => {
  const previous = globalThis.document;
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) };
  const scene = new Scene();
  const terrain = buildWorld(scene, { levels: [], regions: [], size: 160 });
  const butterfly = scene.getObjectByName('meadowButterfly');
  const tick = (elapsed, reduce = false) => terrain.ambience(elapsed, spawn, reduce);
  assert.equal(tick(0), false);
  assert.equal(tick(2500), true);
  assert.equal(butterfly.visible, true);
  const flower = butterfly.position.clone();
  assert.equal(tick(2550), false);
  assert.equal(tick(4500), true);
  assert.ok(butterfly.position.y > flower.y + .7);
  assert.equal(tick(6375), true);
  assert.ok(flower.distanceTo(butterfly.position) < .001);
  assert.equal(tick(6500), true);
  assert.equal(butterfly.visible, false);
  assert.equal(tick(21000), false);
  assert.equal(tick(24500), true);
  assert.equal(tick(24500, true), true);
  assert.equal(tick(24625, true), false);
  assert.equal(butterfly.visible, false);
});

test('不同的学习反馈只生成一次星光，结束或中止会释放材质和几何体', () => {
  for (const [kind, count] of [['learned', 5], ['breakthrough', 8], ['chapter', 12]]) {
    const scene = new Scene();
    const tick = makeSparkles(scene, { gx: 12, gz: 20 }, kind);
    const group = scene.children[0];
    assert.equal(group.children.length, count);
    assert.deepEqual(group.position.toArray(), [12, 0, 20]);
    let released = 0;
    for (const resource of [group.children[0].geometry, group.children[0].material, group.children[1].material]) {
      resource.addEventListener('dispose', () => released++);
    }
    assert.equal(tick(400, true), true);
    assert.ok(group.children.every(child => child.scale.x > 0));
    assert.equal(kind === 'chapter' ? tick(2000, true) : tick(500, false), false);
    assert.equal(released, 3);
    assert.equal(scene.children.length, 0);
  }
});

test('小屋和地图按本地钟点选择四段光线，夜间保留灯光', () => {
  assert.equal(daylight(5).night, true);
  assert.deepEqual(daylight(6), daylight(8));
  assert.deepEqual(daylight(9), daylight(15));
  assert.deepEqual(daylight(16), daylight(18));
  assert.deepEqual(daylight(19), daylight(0));
  assert.equal(new Set([0, 6, 9, 16].map(hour => daylight(hour).sky)).size, 4);
});
