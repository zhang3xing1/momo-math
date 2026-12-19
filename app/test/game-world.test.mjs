import assert from 'node:assert/strict';
import test from 'node:test';
import { Scene } from '../public/game/vendor/three.module.js';
import { buildWorld } from '../public/game/scene-art.js';
import { layoutWorld } from '../public/game/scene-layout.js';

test('跨章定位后只组装镜头附近的宝箱，回到原处仍能定位推荐标记', t => {
  // The real Three.js model needs only a drawing surface here, no WebGL device.
  const noop = () => {};
  const context = { fillRect: noop, translate: noop, rotate: noop, arc: noop, beginPath: noop,
    moveTo: noop, lineTo: noop, fill: noop };
  const previous = globalThis.document;
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };

  const chapters = Array.from({ length: 26 }, (_, i) => ({ key: `chapter-${i}`, methodCount: i === 22 ? 217 : 4 }));
  const levels = chapters.flatMap(({ key, methodCount }) => Array.from({ length: methodCount }, (_, i) => ({
    id: `${key}:${i}`, chapterKey: key, open: true, phase: i % 2 ? 'idle' : 'progress', retry: i % 2 ? 0 : 1,
    recommended: key === chapters[0].key && i === 0,
  })));
  const world = layoutWorld(chapters, levels);
  const scene = new Scene();
  const terrain = buildWorld(scene, world);
  const origin = terrain.recommended;
  const compassAt = terrain.compass.position.clone();
  const viewAt = ({ gx, gz }) => terrain.nearby(gx, gz, 1.4);
  const initial = viewAt(origin);
  assert.equal(viewAt({ gx: origin.gx + 1, gz: origin.gz + 1 }), initial);
  assert.ok(initial.levels.includes(origin));
  const distant = viewAt(world.levels.at(-1));
  assert.ok(distant.levels.includes(world.levels.at(-1)));
  assert.ok(!distant.levels.includes(origin));
  for (const { cx, cz } of world.regions) {
    const view = terrain.nearby(cx, cz, 1.4);
    terrain.drawForest(view.trees);
    assert.ok(view.levels.length < levels.length);
    for (const mesh of scene.children.filter(m => m.isInstancedMesh && m.visible)) {
      assert.ok(mesh.count > 0 && mesh.count <= mesh.instanceMatrix.count);
    }
  }
  assert.deepEqual(viewAt(origin).levels, initial.levels);
  assert.deepEqual(terrain.compass.position, compassAt);
  assert.equal(scene.getObjectByName('recommendedCompass'), terrain.compass);
});
