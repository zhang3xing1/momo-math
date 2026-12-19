import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Raycaster, Plane, Vector3 } from '../public/game/vendor/three.module.js';
import { facingBetween } from '../public/game/direction.js';
import { stepOnMap } from '../public/game/scene.js';

function viewAt({ gx, gz }, aspect = 1.6) {
  const camera = new PerspectiveCamera(42, aspect, .1, 200);
  camera.position.set(gx, 9, gz + 14.43);
  camera.lookAt(gx, .9, gz);
  camera.updateMatrixWorld();
  return camera;
}

const origin = { gx: 22, gz: 38, facing: 'nw' };
const directions = [
  ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0], ['se', 1, 1],
  ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0], ['nw', -1, -1],
];

test('横屏和竖屏下，键盘八向与点击脚边八个屏幕方向一致', () => {
  const ground = new Plane(new Vector3(0, 1, 0));
  for (const aspect of [.55, 1, 2.4]) {
    const camera = viewAt(origin, aspect);
    const feet = new Vector3(origin.gx, 0, origin.gz).project(camera);
    for (const [facing, x, y] of directions) {
      const next = stepOnMap(origin, .1 * x, .1 * y, 160);
      assert.equal(facingBetween(origin, next, viewAt(next, aspect)), facing);
      const caster = new Raycaster();
      caster.setFromCamera({ x: feet.x + x * .15 / aspect, y: feet.y - y * .15 }, camera);
      const hit = caster.ray.intersectPlane(ground, new Vector3());
      assert.equal(facingBetween(origin, { gx: hit.x, gz: hit.z }, camera), facing);
    }
  }
});

test('定位按站位与宝箱的屏幕夹角，停步和镜头重置保持朝向', () => {
  for (const sign of [-1, 1]) {
    for (const [x, z, expected] of [[2.7, 1.5, 'e'], [2.9, .4, 'e'], [2.4, 2.4, 'ne']]) {
      const level = { gx: origin.gx + sign * x, gz: origin.gz - z };
      const camera = viewAt({ gx: origin.gx + sign * x / 2, gz: origin.gz - z / 2 });
      assert.equal(facingBetween(origin, level, camera), sign > 0 ? expected : expected.replace('e', 'w'));
      assert.equal(facingBetween(origin, origin, camera), 'nw');
      assert.equal(facingBetween(origin, { ...origin, gx: origin.gx + 1e-10 }, camera), 'nw');
    }
  }
});

test('地图边界与湖岸阻挡单轴时沿另一轴切图，完全受阻保持朝向', () => {
  for (const [gx, gz, dx, dz, expected] of [
    [2, 30, -.1, -.1, 'n'], [160, 30, .1, .1, 's'], [10, 2, -.1, -.1, 'w'],
    [10, 160, .1, .1, 'e'], [42, 44.5, .1, -.1, 'e'], [35, 40, .1, -.1, 'n'],
    [2, 2, -.1, -.1, 'sw'], [42, 44.5, 0, -.1, 'sw'],
  ]) {
    const from = { gx, gz, facing: 'sw' };
    const next = stepOnMap(from, dx, dz, 160);
    assert.equal(facingBetween(from, next, viewAt(next)), expected);
  }
});
