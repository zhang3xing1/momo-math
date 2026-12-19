import * as THREE from './vendor/three.module.js';

// The sheet faces left. Mirror the three eastward views about the foot anchor.
// Column zero is planted. The next eight are a trot, with opposite paws paired.
const ROW = { n: 0, nw: 1, w: 2, sw: 3, s: 4, se: 3, e: 2, ne: 1 };
const WIDTH = 48, HEIGHT = 36, WALK_FRAMES = 8;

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

  function paint({ gx, gz, facing, moving, frame }) {
    sprite.position.set(gx, 0, gz);
    if (!loaded) return;
    const row = ROW[facing] ?? ROW.sw;
    // pet-trail advances at 60 units/s. Three units per cel gives 2.5 strides/s.
    const column = moving ? 1 + Math.floor(frame / 3) % WALK_FRAMES : 0;
    const pose = facing + column;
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
    ctx.drawImage(sheet, column * WIDTH, row * HEIGHT, WIDTH, HEIGHT, 0, 2, WIDTH, HEIGHT);
    ctx.restore();
    texture.needsUpdate = true;
  }
  return { paint, ready, sprite };
}
