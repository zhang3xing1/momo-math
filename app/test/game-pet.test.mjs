import assert from 'node:assert/strict';
import test from 'node:test';
import { createPet } from '../public/game/pet-trail.js';

function at(pet, gx, gz) {
  assert.ok(Math.hypot(pet.gx - gx, pet.gz - gz) < 1e-8);
}

test('第 30 关向右上走到湖边，边牧经过宝箱后仍在足迹上，停下不再步进', () => {
  const player = { gx: 37.53, gz: 54.90, facing: 'ne' };
  const { pet, follow } = createPet(player);
  for (let i = 0; i < 110; i++) {
    player.gx += .11 / Math.SQRT2;
    player.gz -= .11 / Math.SQRT2;
    follow(1000 / 60);
    at(pet, player.gx - 2.1 / Math.SQRT2, player.gz + 2.1 / Math.SQRT2);
  }
  assert.equal(pet.moving, true);
  follow(16);
  assert.equal(pet.moving, false);
  const stopped = { ...pet };
  for (let i = 0; i < 240; i++) follow(16);
  assert.deepEqual(pet, stopped);
});

test('直角转弯沿原路走，停步同向，跨章定位清除旧足迹', () => {
  const player = { gx: 10, gz: 20, facing: 'se' };
  const { pet, follow, reset } = createPet(player);
  player.gx += 4;
  follow(16);
  player.gz -= 1;
  player.facing = 'ne';
  follow(16);
  at(pet, 12.9, 20);
  follow(16);
  assert.equal(pet.facing, 'ne');
  player.gz -= 2;
  follow(16);
  at(pet, 14, 19.1);
  Object.assign(player, { gx: 210, gz: 85, facing: 'nw' });
  reset();
  at(pet, 210 + 2.1 / Math.SQRT2, 85 + 2.1 / Math.SQRT2);
  assert.equal(pet.moving, false);
  for (const facing of ['se', 'ne', 'nw', 'sw']) {
    const x = facing.endsWith('e') ? 1 : -1, z = facing.startsWith('s') ? 1 : -1;
    for (let i = 0; i < 45; i++) {
      player.gx += x * .1;
      player.gz += z * .1;
      follow(21);
    }
    at(pet, player.gx - x * 2.1 / Math.SQRT2, player.gz - z * 2.1 / Math.SQRT2);
    assert.equal(pet.facing, facing);
  }
});
