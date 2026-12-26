import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, PerspectiveCamera, Scene, Vector3 } from '../public/game/vendor/three.module.js';
import { buildWorld, makeMarker } from '../public/game/scene-art.js';
import { layoutWorld } from '../public/game/scene-layout.js';

function mockCanvas(t) {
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
}

test('跨章定位后只组装镜头附近的宝箱，回到原处仍能定位推荐标记', t => {
  mockCanvas(t);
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

test('各阶段宝箱的定位箭头在上下浮动时均处于箱盖和关卡标签之间', t => {
  mockCanvas(t);
  const camera = new PerspectiveCamera(42, 1.4, .1, 200);
  camera.position.set(21.35, 9, 20.75 + 14.43);
  camera.lookAt(21.35, .9, 20.75);
  camera.updateMatrixWorld();
  const label = new Vector3(20, 4, 20).project(camera).y;
  function projectedY(mesh, matrix) {
    const points = mesh.geometry.attributes.position;
    return Array.from({ length: points.count }, (_, i) =>
      new Vector3().fromBufferAttribute(points, i).applyMatrix4(matrix).project(camera).y);
  }
  for (const phase of ['closed', 'idle', 'progress', 'done']) {
    const scene = new Scene(), mark = makeMarker(scene);
    const level = { gx: 20, gz: 20, phase, retry: phase === 'progress' ? 1 : 0 };
    buildWorld(scene, { levels: [level], regions: [], size: 48 }).nearby(20, 20, camera.aspect);
    const chest = [];
    for (const mesh of scene.children.filter(node => node.isInstancedMesh)) {
      for (let i = 0; i < mesh.count; i++) {
        const matrix = new Matrix4();
        mesh.getMatrixAt(i, matrix);
        const { x, z } = new Vector3().setFromMatrixPosition(matrix);
        if (Math.hypot(x - 20, z - 20) < 1.5) chest.push(...projectedY(mesh, matrix));
      }
    }
    assert.ok(chest.length > 0);
    for (const time of [0, Math.PI / 2 / .0036, 3 * Math.PI / 2 / .0036]) {
      mark(level, time);
      scene.updateMatrixWorld();
      const arrow = scene.getObjectByName('locateArrow').children.flatMap(m => projectedY(m, m.matrixWorld));
      assert.ok(Math.min(...arrow) > Math.max(...chest), phase);
      assert.ok(Math.max(...arrow) < label, phase);
    }
  }
});

test('只有附近的橙旗随风飘动，旗杆侧固定，减少动态时立即复位', t => {
  mockCanvas(t);
  const scene = new Scene();
  const level = { gx: 20, gz: 20, phase: 'progress', retry: 1 };
  const terrain = buildWorld(scene, { levels: [level], regions: [], size: 48 });
  terrain.nearby(20, 20, 1.4);
  const cloth = scene.children.find(m => m.isInstancedMesh && m.geometry.parameters.widthSegments === 8);
  const { position, uv } = cloth.geometry.attributes;
  const rest = position.array.slice();
  assert.equal(terrain.ambience(1375, { gx: 41, gz: 42 }, false), false);
  assert.equal(terrain.ambience(1500, level, false), true);
  assert.notDeepEqual(position.array, rest);
  for (let i = 0; i < position.count; i++) {
    if (!uv.getX(i)) assert.equal(position.getZ(i), 0);
  }
  assert.equal(terrain.ambience(1500, level, true), true);
  assert.deepEqual(position.array, rest);
});
