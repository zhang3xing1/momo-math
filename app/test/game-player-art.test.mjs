import assert from 'node:assert/strict';
import test from 'node:test';
import { makeGirl } from '../public/game/scene-art.js';
import { idlePose } from '../public/game/companion-idle.js';
import { NearestFilter, Scene } from '../public/game/vendor/three.module.js';

const directions = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

test('等待时边牧先嗅闻，随后小禾回望，短暂整理书包后恢复站姿', () => {
  const rest = { girl: 0, pet: 0 };
  assert.deepEqual(idlePose(0), rest);
  assert.equal(idlePose(2250).pet, 'sniff');
  assert.deepEqual(idlePose(4000), { girl: 'glance', pet: 'alert' });
  assert.equal(idlePose(10625).girl, 'tug');
  assert.deepEqual(idlePose(12500), rest);
  assert.deepEqual(idlePose(26000), rest);
});

test('八向驻足动作保持脚跟与阴影，走动不沿用驻足姿势', t => {
  const { paint, pixels, context, texture } = player(t);
  for (const facing of directions) {
    const state = { gx: 1, gz: 3, facing, moving: false, frame: 0 };
    paint(state);
    const shadow = context.shadow;
    const poses = new Set();
    for (const gesture of [0, 'reach', 'tug', 'glance']) {
      paint(state, gesture);
      poses.add(pixels.flat().join(''));
      assert.ok(pixels.flat().includes('#f4b453'));
      assert.equal(pixels.findLastIndex(row => row.includes('#3a2a2e')), 76);
      assert.deepEqual(context.shadow, shadow);
      const version = texture.version;
      paint(state, gesture);
      assert.equal(texture.version, version);
    }
    assert.equal(poses.size, 4, facing);
    paint({ ...state, moving: true }, 'tug');
    const version = texture.version;
    paint({ ...state, moving: true });
    assert.equal(texture.version, version);
  }
});

// Use the real sprite and texture, rasterizing the opaque pixel art separately
// from the translucent shadow so it cannot hide a floating foot.
function player(t) {
  const original = globalThis.document;
  t.after(() => {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  });
  const pixels = [];
  const context = {
    clearRect(x, y, width, height) {
      pixels.length = 0;
      for (let row = 0; row < height; row++) pixels.push(Array(width).fill('.'));
    },
    fillRect(x, y, w, h) {
      assert.ok([x, y, w, h].every(Number.isInteger));
      assert.ok(x >= 0 && y >= 0 && x + w <= pixels[0].length && y + h <= pixels.length);
      for (let row = y; row < y + h; row++) pixels[row].fill(this.fillStyle, x, x + w);
    },
    beginPath() {}, ellipse(...args) { this.shadow = args; }, fill() {},
  };
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  const scene = new Scene();
  const paint = makeGirl(scene);
  const [sprite] = scene.children;
  const texture = sprite.material.map;
  const draw = (facing, moving = false, frame = 0) => {
    paint({ gx: 1, gz: 2, facing, moving, frame });
    return pixels.map(row => row.join('')).join('\n');
  };
  return { paint, draw, pixels, context, sprite, texture };
}

test('小禾八向各有辨识度，向上露背、向下露脸，侧面单眼，左右朝屏幕对应方向', t => {
  const { draw, pixels } = player(t);
  const views = new Set();
  for (const facing of directions) {
    views.add(draw(facing));
    const colors = pixels.flat();
    for (const color of ['#3a2419', '#d94f6e', '#c2557a', '#3f4a78', '#f1ece4', '#3a2a2e']) {
      assert.ok(colors.includes(color), `${facing} 缺少 ${color}`);
    }
    const eyes = pixels.find(row => row.includes('#2a1a14')) || [];
    const count = eyes.filter(pixel => pixel === '#2a1a14').length;
    assert.equal(count, facing.startsWith('n') ? 0 : facing.startsWith('s') ? 4 : 2, facing);
    // Check the cheek even when looking away, where no eyes are visible.
    const top = pixels.findIndex(row => row.includes('#d94f6e'));
    const face = pixels[top + 12];
    const left = face.slice(0, face.length / 2).filter(c => c === '#ecc09a').length;
    const right = face.slice(face.length / 2).filter(c => c === '#ecc09a').length;
    assert.equal(Math.sign(right - left), facing.endsWith('e') ? 1 : facing.endsWith('w') ? -1 : 0, facing);
  }
  assert.equal(views.size, 8);
});

test('八向交替迈步时始终有鞋底落在锚点，阴影固定，停步后恢复同向站姿', t => {
  const { draw, pixels, context, sprite, texture } = player(t);
  const ground = texture.image.height * (1 - sprite.center.y);
  draw('s');
  const shadow = context.shadow;
  assert.equal(shadow[0], texture.image.width * sprite.center.x);
  for (const facing of directions) {
    const idle = draw(facing);
    const poses = new Set();
    const steps = [];
    for (let frame = 0; frame < 32; frame++) {
      poses.add(draw(facing, true, frame));
      assert.equal(pixels.findLastIndex(row => row.includes('#3a2a2e')) + 1, ground, `${facing} ${frame}`);
      assert.deepEqual(context.shadow, shadow);
      if (frame === 8 || frame === 24) steps.push(pixels[ground - 1].join(''));
    }
    assert.ok(poses.size >= 4, facing);
    assert.notEqual(steps[0], steps[1], facing);
    assert.equal(draw(facing, true, 0), draw(facing, true, 32));
    assert.equal(draw(facing, false, 35), idle);
    assert.equal(pixels.findLastIndex(row => row.includes('#3a2a2e')) + 1, ground);
  }
});

test('同姿势移动只更新坐标，转向与停步刷新像素贴图', t => {
  const { paint, sprite, texture } = player(t);
  assert.equal(texture.magFilter, NearestFilter);
  assert.equal(texture.minFilter, NearestFilter);
  const pose = { gx: 2, gz: 8, facing: 'ne', moving: true, frame: 8 };
  paint(pose);
  const version = texture.version;
  paint({ ...pose, gx: 2.1, gz: 7.9, frame: 9.5 });
  assert.deepEqual(sprite.position.toArray(), [2.1, 0, 7.9]);
  assert.equal(texture.version, version);
  paint({ ...pose, facing: 'e' });
  assert.equal(texture.version, version + 1);
  paint({ ...pose, facing: 'e', moving: false });
  paint({ ...pose, facing: 'e', moving: false, frame: 15 });
  assert.equal(texture.version, version + 2);
});
