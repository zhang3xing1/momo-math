import * as THREE from './vendor/three.module.js';

// The sheet faces left. Mirror the three eastward views about the foot anchor.
// Column zero is planted. The next eight are a trot, with opposite paws paired.
const ROW = { n: 0, nw: 1, w: 2, sw: 3, s: 4, se: 3, e: 2, ne: 1 };
const WIDTH = 48, HEIGHT = 36, WALK_FRAMES = 8;

// Head silhouettes in the five planted cels, as strips [left, right, bottom].
// The tail, paws and body keep their original pixels throughout the gesture.
const heads = [
  [[12, 32, 11]],
  [[4, 27, 12], [8, 21, 17]],
  [[1, 22, 13], [1, 20, 16], [1, 18, 18], [1, 15, 19], [1, 11, 21]],
  [[3, 27, 12], [3, 24, 16], [6, 20, 19], [8, 17, 22], [9, 15, 24]],
  [[12, 32, 9], [12, 35, 15], [15, 32, 18], [19, 29, 22]],
];

function drawGesture(ctx, sheet, row, gesture) {
  const strips = heads[row];
  const offset = gesture === 'alert' ? -2 : (gesture === 'dip' ? 2 : 4);
  const blit = (x, y, w, h, dy = 0) =>
    ctx.drawImage(sheet, x, row * HEIGHT + y, w, h, x, 2 + y + dy, w, h);
  // A little fur behind the jaw covers the revealed neck on the upward nod.
  if (offset < 0) {
    ctx.fillStyle = row > 1 ? '#e5e0da' : '#444046';
    const [x, y, w] = [[17, 9, 14], [13, 10, 9], [12, 11, 8], [12, 10, 10], [17, 13, 14]][row];
    ctx.fillRect(x, y + 2, w, strips.at(-1)[2] - y);
  }
  let y = 0;
  for (const [left, right, bottom] of strips) {
    blit(0, y, left, bottom - y);
    blit(right, y, WIDTH - right, bottom - y);
    y = bottom;
  }
  blit(0, y, WIDTH, HEIGHT - y);
  y = 0;
  for (const [left, right, bottom] of strips) {
    blit(left, y, right - left, bottom - y, offset);
    y = bottom;
  }
}

export function makeCollie(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH; canvas.height = 38;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, transparent: true, depthWrite: false, alphaTest: 0.2,
  }));
  sprite.scale.set(1.5, 1.5 * canvas.height / WIDTH, 1);
  sprite.center.set(0.5, 0.06);
  scene.add(sprite);

  const sheet = new Image();
  let loaded = false, previous;
  const ready = new Promise(resolve => {
    sheet.onload = () => {
      loaded = sheet.naturalWidth === WIDTH * (WALK_FRAMES + 1) && sheet.naturalHeight === HEIGHT * 5;
      resolve(loaded);
    };
    sheet.onerror = () => resolve(false);
    sheet.src = new URL('./pet-collie-stride.png', import.meta.url).href;
  });

  function paint({ gx, gz, facing, moving, frame }, gesture = 0) {
    sprite.position.set(gx, 0, gz);
    if (!loaded) return;
    const row = ROW[facing] ?? ROW.sw;
    // pet-trail advances at 60 units/s. Three units per cel gives 2.5 strides/s.
    const column = moving ? 1 + Math.floor(frame / 3) % WALK_FRAMES : 0;
    if (moving) gesture = 0;
    const pose = facing + column + ':' + gesture;
    if (pose === previous) return;
    previous = pose;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.beginPath();
    ctx.ellipse(24, 35.5, facing === 'n' || facing === 's' ? 10 : 14, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    if (facing.endsWith('e')) {
      ctx.translate(WIDTH, 0);
      ctx.scale(-1, 1);
    }
    // Every frame has a supporting paw on row 33. The two-pixel inset puts it on the shadow.
    if (gesture) drawGesture(ctx, sheet, row, gesture);
    else ctx.drawImage(sheet, column * WIDTH, row * HEIGHT, WIDTH, HEIGHT, 0, 2, WIDTH, HEIGHT);
    ctx.restore();
    texture.needsUpdate = true;
  }
  return { paint, ready, sprite };
}
