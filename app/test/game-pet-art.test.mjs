import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Scene, NearestFilter } from '../public/game/vendor/three.module.js';
import { makeCollie } from '../public/game/pet-art.js';

// Capture the source rectangle and horizontal transform while using the real
// Three.js sprite, texture and PNG dimensions. No browser dependency in node --test.
function setup(t, parts = null) {
  const calls = [];
  let scale = 1, offset = 0;
  const ctx = {
    clearRect() {}, beginPath() {}, fill() {}, fillRect() {}, ellipse() {}, save() {},
    translate(x, y) { assert.equal(y, 0); offset += x; },
    scale(x, y) { assert.equal(y, 1); scale *= x; },
    restore() { scale = 1; offset = 0; },
    drawImage(image, x, y, w, h, ...destination) {
      if (parts && w * h < 48 * 36) {
        parts.push({ x, y, w, h, destination });
        return;
      }
      assert.deepEqual([w, h], [48, 36]);
      assert.deepEqual(destination, [0, 2, w, h]);
      assert.equal(offset + scale * w / 2, 24);
      calls.push([y / h, x / w, scale]);
    },
  };
  const { document, Image } = globalThis;
  t.after(() => {
    if (document === undefined) delete globalThis.document;
    else globalThis.document = document;
    if (Image === undefined) delete globalThis.Image;
    else globalThis.Image = Image;
  });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  globalThis.Image = class {
    set src(url) {
      const png = readFileSync(new URL(url));
      assert.equal(png.toString('ascii', 1, 4), 'PNG');
      this.naturalWidth = png.readUInt32BE(16);
      this.naturalHeight = png.readUInt32BE(20);
      queueMicrotask(() => this.onload());
    }
  };
  return { ...makeCollie(new Scene()), calls };
}

test('边牧按屏幕八方向选图，镜像不偏移，每个方向独立走完八帧后停步', async t => {
  const { paint, ready, sprite, calls } = setup(t);
  assert.equal(await ready, true);
  const texture = sprite.material.map;
  assert.equal(texture.magFilter, NearestFilter);
  assert.equal(texture.minFilter, NearestFilter);
  const views = [
    ['n', 0, 1], ['ne', 1, -1], ['e', 2, -1], ['se', 3, -1],
    ['s', 4, 1], ['sw', 3, 1], ['w', 2, 1], ['nw', 1, 1],
  ];
  for (const [facing, row, scale] of views) {
    for (let i = 0; i <= 8; i++) {
      paint({ gx: i, gz: 5, facing, moving: true, frame: 3 * i });
      assert.deepEqual(calls.shift(), [row, 1 + i % 8, scale], facing);
    }
    paint({ gx: 8, gz: 5, facing, moving: false, frame: 24 });
    assert.deepEqual(calls.shift(), [row, 0, scale]);
    assert.deepEqual(sprite.center.toArray(), [.5, .06]);
    assert.deepEqual(sprite.scale.toArray(), [1.5, 1.5 * 38 / 48, 1]);
  }
});

test('嗅闻和抬头只移动原始站姿的头部，保持脚掌位置，走动立即恢复步态', async t => {
  const parts = [];
  const { paint, ready, sprite, calls } = setup(t, parts);
  await ready;
  for (const facing of ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']) {
    const pet = { gx: 3, gz: 4, facing, moving: false, frame: 0 };
    for (const gesture of ['sniff', 'dip', 'alert']) {
      parts.length = 0;
      paint(pet, gesture);
      const version = sprite.material.map.version;
      paint(pet, gesture);
      assert.equal(sprite.material.map.version, version);
      assert.equal(parts.reduce((sum, p) => sum + p.w * p.h, 0), 48 * 36);
      assert.ok(parts.some(p => p.destination[1] !== p.y % 36 + 2));
      for (const { x, y, w, h, destination } of parts) {
        assert.equal(destination[0], x);
        assert.deepEqual(destination.slice(2), [w, h]);
        assert.ok(destination[1] >= 0 && destination[1] + h <= 38);
        if (y % 36 + h > 29) assert.equal(destination[1], y % 36 + 2);
      }
    }
    paint({ ...pet, moving: true }, 'sniff');
    assert.equal(calls.shift()[1], 1);
  }
});

test('加载中和同一帧内也更新位置，停步后不重复上传贴图，原地换向立即重绘', async t => {
  const { paint, ready, sprite, calls } = setup(t);
  const pet = { gx: 1, gz: 2, facing: 'w', moving: true, frame: 3 };
  paint(pet);
  assert.deepEqual(sprite.position.toArray(), [1, 0, 2]);
  assert.equal(calls.length, 0);
  await ready;
  paint(pet);
  paint({ ...pet, gx: 3, frame: 5.9 });
  assert.deepEqual(sprite.position.toArray(), [3, 0, 2]);
  paint({ ...pet, moving: false });
  const version = sprite.material.map.version;
  paint({ ...pet, moving: false, frame: 42 });
  assert.equal(sprite.material.map.version, version);
  paint({ ...pet, moving: false, facing: 'e' });
  assert.deepEqual(calls, [[2, 2, 1], [2, 0, 1], [2, 0, -1]]);
});
