import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera } from '../public/game/vendor/three.module.js';
import { createPet } from '../public/game/pet-trail.js';
import { facingBetween } from '../public/game/direction.js';
import { stepOnMap } from '../public/game/scene.js';
import { inWater, standSpot } from '../public/game/scene-layout.js';

function at(pet, gx, gz) {
  assert.ok(Math.hypot(pet.gx - gx, pet.gz - gz) < 1e-8);
}

test('第 30 关右上经过宝箱再向北走到湖岸，边牧沿原路跟随，停下不再步进', () => {
  const chest = { gx: 40.22957, gz: 53.39812 };
  const level32 = { gx: 43.42480, gz: 57.77244 };
  const player = standSpot(chest, [chest, level32]);
  at(player, chest.gx - 2.7, chest.gz + 1.5);
  const camera = new PerspectiveCamera(42, 1.6, .1, 200);
  function aim(gx, gz) {
    camera.position.set(gx, 9, gz + 14.43);
    camera.lookAt(gx, .9, gz);
    camera.updateMatrixWorld();
  }
  aim((player.gx + chest.gx) / 2, (player.gz + chest.gz) / 2);
  player.facing = facingBetween(player, chest, camera);
  assert.equal(player.facing, 'e');
  const { pet, follow } = createPet(player, camera);
  function walk(dx, dz) {
    const from = { ...player };
    Object.assign(player, stepOnMap(player, dx, dz, 160));
    aim(player.gx, player.gz);
    player.facing = facingBetween(from, player, camera);
    follow(1000 / 60);
    assert.ok(!inWater(pet.gx, pet.gz));
  }
  const d = .11 / Math.SQRT2;
  for (let i = 1; i <= 110; i++) {
    walk(d, -d);
    assert.equal(player.facing, 'ne');
    assert.equal(pet.facing, i < 20 ? 'e' : 'ne');
    if (i >= 20) at(pet, player.gx - 2.1 / Math.SQRT2, player.gz + 2.1 / Math.SQRT2);
  }
  assert.equal(pet.moving, true);
  walk(0, -.11);
  assert.equal(player.facing, 'n');
  assert.equal(pet.facing, 'ne');
  for (let i = 0; i < 40; i++) walk(0, -.11);
  assert.ok(inWater(player.gx, player.gz - .11));
  at(pet, player.gx, player.gz + 2.1);
  assert.equal(pet.facing, 'n');
  assert.equal(pet.moving, false);
  const stopped = { ...pet };
  for (let i = 0; i < 240; i++) follow(16);
  assert.deepEqual(pet, stopped);
});

test('边牧沿斜率较小的点击路线前进，按屏幕投影保持侧身', () => {
  const player = { gx: 10, gz: 20, facing: 'e' };
  const camera = new PerspectiveCamera(42, 1.6, .1, 200);
  const { pet, follow } = createPet(player, camera);
  for (let i = 0; i < 40; i++) {
    player.gx += .1;
    player.gz -= .06;
    camera.position.set(player.gx, 9, player.gz + 14.43);
    camera.lookAt(player.gx, .9, player.gz);
    camera.updateMatrixWorld();
    follow(16);
    assert.equal(pet.facing, 'e');
  }
  assert.ok(pet.gz < 20);
});

test('直角转弯中途停步，边牧保留自己的朝向，继续走到拐点再转向', () => {
  const player = { gx: 10, gz: 20, facing: 'e' };
  const { pet, follow } = createPet(player);
  player.gx += 4;
  follow(16);
  player.gz -= 1;
  player.facing = 'n';
  follow(16);
  at(pet, 12.9, 20);
  assert.equal(pet.facing, 'e');
  const frame = pet.frame;
  follow(16);
  assert.equal(pet.facing, 'e');
  assert.equal(pet.moving, false);
  assert.equal(pet.frame, frame);
  player.gz -= 1.1;
  follow(16);
  at(pet, 14, 20);
  assert.equal(pet.facing, 'e');
  player.gz -= .9;
  follow(16);
  at(pet, 14, 19.1);
  assert.equal(pet.facing, 'n');
});

test('八向跨章重置在身后，清除旧足迹与步态', () => {
  const player = { gx: 10, gz: 20, facing: 'se' };
  const { pet, follow, reset } = createPet(player);
  for (const [facing, x, z] of [
    ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0], ['se', 1, 1],
    ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0], ['nw', -1, -1],
  ]) {
    Object.assign(player, { gx: 210, gz: 85, facing });
    reset();
    const offset = 2.1 / Math.hypot(x, z);
    at(pet, 210 - x * offset, 85 - z * offset);
    assert.equal(pet.moving, false);
    assert.equal(pet.frame, 0);
    for (let i = 0; i < 45; i++) {
      player.gx += x * .1;
      player.gz += z * .1;
      follow(21);
      at(pet, player.gx - x * offset, player.gz - z * offset);
      assert.equal(pet.facing, facing);
    }
  }
});

test('第 108 关身后是水，定位时边牧留在岸上并朝向主人公', () => {
  const player = { gx: 72.03847, gz: 69.14873, facing: 'w' };
  const { pet, follow } = createPet(player);
  assert.ok(inWater(player.gx + 2.1, player.gz));
  assert.ok(!inWater(pet.gx, pet.gz));
  follow(16);
  assert.equal(pet.facing, 'e');
});
