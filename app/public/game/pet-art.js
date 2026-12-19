import * as THREE from './vendor/three.module.js';

// Border collie sprites for the four diagonal facings, like the girl:
// sw/se = front-left/front-right (face, white blaze, ears and chest toward the camera),
// nw/ne = back-left/back-right (back of the head, raised tail with white tip, no face).
// The drawings use the palette and pixel size of the reference side view (pet-collie.png).
const VIEWS = { sw: 'front-l', se: 'front-r', nw: 'back-l', ne: 'back-r' };

export function makeCollie(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = 48; canvas.height = 38;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, transparent: true, depthWrite: false, alphaTest: 0.2,
  }));
  sprite.scale.set(1.5, 1.5 * 38 / 48, 1);
  sprite.center.set(0.5, 0.06);
  scene.add(sprite);
  const images = {};
  let previous;
  const ready = Promise.all(Object.entries(VIEWS).map(([facing, name]) => new Promise(resolve => {
    const img = new Image();
    img.onload = () => { images[facing] = img; previous = undefined; resolve(true); };
    img.onerror = () => resolve(false);
    img.src = new URL('./pet-collie-' + name + '.png', import.meta.url).href;
  }))).then(results => results.every(Boolean));
  function paint(pet) {
    sprite.position.set(pet.gx, 0, pet.gz);
    const img = images[pet.facing] || images.sw;
    if (!img) return;
    const step = pet.moving ? (pet.frame >> 2) % 2 : -1;
    const bob = pet.moving ? (pet.frame >> 1) % 2 : 0;
    const pose = pet.facing + step + bob;
    if (pose === previous) return;
    previous = pose;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.beginPath(); ctx.ellipse(24, 35.5, 14, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    const x = Math.round(24 - img.naturalWidth / 2), y = 34 - img.naturalHeight;
    ctx.drawImage(img, x, y - bob);
    if (step >= 0) {
      // Walking: lift alternate paws by one pixel.
      const cols = pet.facing.endsWith('e') ? [x + 4, x + img.naturalWidth - 8] : [x + 3, x + img.naturalWidth - 7];
      ctx.clearRect(cols[step], 33, 4, 1);
    }
    texture.needsUpdate = true;
  }
  return { paint, ready, sprite };
}
