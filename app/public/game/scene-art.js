import * as THREE from './vendor/three.module.js';
import { hash01, indexPoints, inWater, spawn, waters } from './scene-layout.js';

function pxCanvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
function makeGrassTex() {
  return pxCanvas(32, 32, (g, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = (x * 3 + y * 7 + x * y) & 3;
      g.fillStyle = n === 0 ? '#5d9c3b' : n === 1 ? '#6aab45' : n === 2 ? '#4e8f32' : '#73b34c';
      g.fillRect(x, y, 1, 1);
    }
    for (let i = 0; i < 3; i++) {
      const cx = 4 + i * 10, cy = 6 + (i * 7) % 18;
      for (let yy = -2; yy <= 2; yy++) for (let xx = -2; xx <= 2; xx++) {
        if (xx * xx + yy * yy > 4.5) continue;
        if ((xx + yy + i) & 1) continue;
        g.fillStyle = ((xx + yy) & 1) ? '#7a5c40' : '#8b6b4a';
        g.fillRect((cx + xx + w) % w, (cy + yy + h) % h, 1, 1);
      }
    }
  });
}

function makeDirtTex() {
  return pxCanvas(16, 16, (g, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = (x * 5 + y * 9) & 3;
      g.fillStyle = n === 0 ? '#8b6b4a' : n === 1 ? '#7a5c40' : n === 2 ? '#9a7854' : '#6e5138';
      g.fillRect(x, y, 1, 1);
    }
  });
}

function makeStoneTex() {
  return pxCanvas(16, 16, (g, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = ((x ^ y) * 3 + x) & 3;
      const v = 150 + n * 12;
      g.fillStyle = 'rgb(' + v + ',' + (v - 2) + ',' + (v - 6) + ')';
      g.fillRect(x, y, 1, 1);
    }
    g.fillStyle = '#9a9a9a';
    g.fillRect(0, 7, 16, 1); g.fillRect(7, 0, 1, 16);
  });
}

function makeBarkTex() {
  return pxCanvas(16, 16, (g, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = (x + y * 2) & 3;
      g.fillStyle = n === 0 ? '#6b4f2e' : n === 1 ? '#5a4126' : n === 2 ? '#7a5a36' : '#4a3520';
      g.fillRect(x, y, 1, 1);
    }
    g.fillStyle = '#3d2a18';
    g.fillRect(3, 0, 1, 16); g.fillRect(10, 0, 1, 16);
  });
}

function makeLeafTex(rgb) {
  return pxCanvas(16, 16, (g, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = (x * 5 + y * 11) & 3;
      const r = Math.min(255, rgb[0] + n * 8);
      const gg = Math.min(255, rgb[1] + n * 6);
      const b = Math.min(255, rgb[2] + n * 4);
      g.fillStyle = 'rgb(' + r + ',' + gg + ',' + b + ')';
      g.fillRect(x, y, 1, 1);
    }
  });
}

function makeWaterTex() {
  return pxCanvas(64, 64, (g, w, h) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const wave = Math.sin(x * 0.35 + y * 0.18) * 0.5 + Math.sin(x * 0.12 - y * 0.28) * 0.5;
      const n = ((x * 7 + y * 13) & 15) / 15;
      const t = 0.45 + wave * 0.18 + n * 0.12;
      const r = Math.floor(48 + t * 40);
      const gr = Math.floor(110 + t * 55);
      const b = Math.floor(130 + t * 60);
      g.fillStyle = 'rgb(' + r + ',' + gr + ',' + b + ')';
      g.fillRect(x, y, 1, 1);
    }
    // sparse bright ripple dashes
    for (let i = 0; i < 40; i++) {
      const x = (i * 17) % w, y = (i * 29) % h;
      g.fillStyle = 'rgba(220,245,255,0.35)';
      g.fillRect(x, y, 3 + (i % 3), 1);
    }
  });
}

function matte(map, color, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: map || null,
    color: color || 0xffffff,
    roughness: opts.roughness ?? 0.98,
    metalness: opts.metalness ?? 0.02,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    alphaTest: opts.alphaTest ?? 0,
    depthWrite: opts.depthWrite ?? true,
  });
  if (map) { map.wrapS = map.wrapT = THREE.RepeatWrapping; }
  return m;
}

const girlSole = 77, girlHeight = 54;
// One stride at 60 frame units/s. The second foot follows half a cycle later.
const stride = [0, 4, 6, 4, 0, -4, -6, -4];
// Include foreshortening here so the support foot always stays at zero.
const liftFront = [3, 1, 0, 0, 0, 0, 2, 3];
const liftSide = [3, 1, 0, 0, 0, 0, 0, 2];
const liftBack = [3, 3, 2, 0, 0, 0, 0, 1];

function drawGirl(g, facing, phase) {
  const back = facing.startsWith('n');
  const side = facing === 'e' || facing === 'w';
  const diagonal = facing.length === 2;
  const turned = side || diagonal;
  const mirror = facing.endsWith('w');
  const lift = back ? liftBack : side ? liftSide : liftFront;
  const walking = phase >= 0;
  const swing = walking ? stride[phase] : 0;
  const bob = walking && swing === 0 ? 1 : 0;
  const HAIR = '#3a2419', HAIR_HI = '#5c3c2a', TIE = '#d94f6e';
  const SKIN = '#ecc09a', SKIN_SH = '#d3a27c', EYE = '#2a1a14';
  const TOP = '#c2557a', TOP_SH = '#9d3f60', SKIRT = '#3f4a78', SKIRT_SH = '#313a60';
  const SHOE = '#3a2a2e', SOCK = '#f1ece4';
  // Draw rightward views once. Keep the planted sole independent of the torso bob.
  const R = (x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(32 + (mirror ? -x - w : x), girlSole - girlHeight + y - bob, w, h);
  };
  g.fillStyle = 'rgba(0,0,0,.25)';
  g.beginPath(); g.ellipse(32, girlSole - 1, 12, 3.5, 0, 0, Math.PI * 2); g.fill();

  // In a three-quarter view the nearer shoulder and hip change sides as she turns.
  const nearSide = back ? 1 : -1;
  function limb(x, y, endX, endY, color) {
    for (let row = y; row < endY; row++) {
      const offset = Math.round((endX - x) * (row - y) / (endY - y - 1));
      R(x + offset - 2, row, 4, 1, color);
    }
  }
  function leg(near) {
    const step = near ? swing : -swing;
    const footPhase = near ? phase : (phase + stride.length / 2) % stride.length;
    const up = walking ? lift[footPhase] : 0;
    const hip = (near ? nearSide : -nearSide) * (side ? 1 : 3);
    const ankle = hip + (turned ? step : 0);
    const sole = girlHeight + bob - up;
    const sock = near || !turned ? SOCK : '#cfc7c1';
    limb(hip, 41, ankle, sole - 3, sock);
    R(ankle - 2, sole - 4, 4, 4, SHOE);
    R(ankle - 2, sole - 3, side ? 7 : diagonal ? 5 : 4, 3, SHOE);
    R(ankle - 1, sole - 3, turned ? 3 : 2, 1, '#68474a');
  }
  leg(false); leg(true);

  function arm(near) {
    const step = near ? -swing : swing;
    const x = (near ? nearSide : -nearSide) * (side ? 1 : diagonal ? 6 : 8);
    const reach = side ? step : diagonal ? Math.round(step * 2 / 3) : 0;
    const hand = 32 + Math.round((side ? -Math.abs(step) : back ? -step : step) / 3);
    const skin = near || !turned ? SKIN : SKIN_SH;
    limb(x, 24, x + reach, hand, skin);
    R(x - 2 + reach, hand - 1, 4, 2, skin);
    R(x - 2, 20, 4, 5, near || !turned ? TOP : TOP_SH);
    R(x - 2, 24, 4, 1, TOP_SH);
  }
  arm(false);
  const waist = side ? 5 : 6;
  R(-waist, 18, 2 * waist, 14, TOP);
  R(-waist, 18, 2 * waist, 3, TOP_SH);
  R(-waist, 21, 2, 10, TOP_SH);
  if (!back && !side) {
    const collar = diagonal ? 3 : 0;
    R(collar - 3, 19, 6, 2, SOCK); R(collar - 1, 21, 2, 2, SOCK);
  }
  R(-waist, 31, 2 * waist, 3, SKIRT_SH);
  R(-waist - 1, 34, 2 * waist + 2, 4, SKIRT);
  R(-waist - 2, 38, 2 * waist + 4, 5, SKIRT);
  R(-waist - 2, 42, 2 * waist + 4, 1, SKIRT_SH);
  for (const x of [-5, 0, 5]) R(x - 1, 36, 2, 6, SKIRT_SH);
  arm(true);

  // Bobbed hair, fringe and ribbon. Only the cheek shows on a rear diagonal.
  R(-6, 2, 12, 17, HAIR); R(-8, 5, 16, 12, HAIR);
  R(-7, 3, 14, 4, HAIR); R(-7, 14, turned ? 12 : 14, 6, HAIR);
  R(-5, 4, 10, 2, HAIR_HI); R(-6, 6, 3, 2, HAIR_HI);
  if (back) {
    if (diagonal) {
      R(5, 10, 3, 7, SKIN_SH); R(6, 11, 2, 5, SKIN);
      R(4, 16, 2, 3, SKIN_SH); R(-7, 16, 6, 5, HAIR);
    }
    R(-6, 12, 2, 6, HAIR_HI); R(-3, 15, 1, 4, HAIR_HI);
    R(diagonal ? 0 : 4, 13, 2, 5, HAIR_HI);
  } else {
    const left = side ? 1 : diagonal ? -3 : -5;
    const right = turned ? 8 : 5;
    R(left, 9, right - left, 8, SKIN);
    R(left + 1, 17, right - left - 2, 2, SKIN);
    R(left, 9, 1, 2, HAIR); R(left + 3, 9, 2, 1, HAIR);
    R(-7, 12, 2, 6, HAIR_HI);
    if (side) {
      R(-1, 12, 2, 3, SKIN_SH); R(8, 13, 1, 2, SKIN);
      R(5, 11, 2, 3, EYE); R(3, 14, 2, 1, '#e59279');
    } else {
      const center = diagonal ? 3 : 0;
      R(center - 4, 11, 2, 3, EYE); R(center + 2, 11, 2, 3, EYE);
      R(center - 5, 14, 2, 1, '#e59279'); R(center + 3, 14, 2, 1, '#e59279');
      R(center - 1, 16, 2, 1, '#c07860');
    }
  }
  const tie = side ? -5 : diagonal ? -3 : 0;
  R(tie - 4, 0, 3, 4, TIE); R(tie + 1, 0, 3, 4, TIE);
  R(tie - 1, 1, 2, 2, '#ff96a0');
}

export function makeGirl(scene) {
  const girlCanvas = document.createElement('canvas');
  girlCanvas.width = 64; girlCanvas.height = 80;
  const girlCtx = girlCanvas.getContext('2d');
  girlCtx.imageSmoothingEnabled = false;
  const girlTex = new THREE.CanvasTexture(girlCanvas);
  girlTex.magFilter = girlTex.minFilter = THREE.NearestFilter;
  girlTex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: girlTex, transparent: true, depthWrite: false, alphaTest: 0.2,
  }));
  sprite.scale.set(1.7, 2.25, 1);
  sprite.center.set(0.5, 1 - girlSole / girlCanvas.height);
  scene.add(sprite);
  let previousPose;
  return function paint({ gx, gz, facing, moving, frame }) {
    sprite.position.set(gx, 0, gz);
    const phase = moving ? Math.floor(frame / 4) % stride.length : -1;
    const pose = facing + phase;
    if (pose === previousPose) return;
    previousPose = pose;
    girlCtx.clearRect(0, 0, girlCanvas.width, girlCanvas.height);
    drawGirl(girlCtx, facing, phase);
    girlTex.needsUpdate = true;
  };
}

function makeChestWoodTex(part) {
  // Pixel grain and seams are generated per face.

  return pxCanvas(16, 16, (g) => {
    const pal = ['#9c7442', '#a87f4a', '#b2884f', '#8f6a3b', '#a4794a'];
    const px = (x, y, c) => { g.fillStyle = c; g.fillRect(x, y, 1, 1); };
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const n = Math.floor(hash01('cw' + part + x + ',' + y) * pal.length);
      px(x, y, pal[n]);
    }
    if (part === 'top') {
      // planks running front-to-back with a couple of seams
      g.fillStyle = '#7d5a30';
      g.fillRect(5, 1, 1, 14); g.fillRect(10, 1, 1, 14);
      g.fillStyle = '#bd9459';
      g.fillRect(6, 1, 1, 14); g.fillRect(11, 1, 1, 14);
    } else {
      // horizontal plank grain lines across the whole face
      for (const y of [4, 8, 12]) {
        for (let x = 1; x < 15; x++) if (hash01('gr' + part + x + y) > 0.25) px(x, y, '#86602f');
      }
      // plank end joints
      g.fillStyle = '#7a5529';
      g.fillRect(6, 1, 1, 3); g.fillRect(3, 5, 1, 3); g.fillRect(12, 9, 1, 3); g.fillRect(9, 5, 1, 3);
      // lid bottom edge darker so the split between lid and body reads
      if (part === 'lid') { g.fillStyle = '#4a3016'; g.fillRect(1, 14, 14, 1); }
      if (part === 'body') { g.fillStyle = '#5a3b1b'; g.fillRect(1, 1, 14, 1); }
    }
    // dark outer border
    g.fillStyle = '#3b2611';
    g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1);
    g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
  });
}

function makeChestLatchTex() {
  return pxCanvas(4, 8, (g) => {
    const px = (x, y, c) => { g.fillStyle = c; g.fillRect(x, y, 1, 1); };
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) px(x, y, '#9a9a9a');
    // dark outline
    g.fillStyle = '#3c3c3c';
    g.fillRect(0, 0, 4, 1); g.fillRect(0, 7, 4, 1); g.fillRect(0, 0, 1, 8); g.fillRect(3, 0, 1, 8);
    // light top, darker lower half
    g.fillStyle = '#c4c4c4'; g.fillRect(1, 1, 2, 1);
    g.fillStyle = '#7d7d7d'; g.fillRect(1, 5, 2, 2);
    // keyhole slot
    g.fillStyle = '#2a2a2a'; g.fillRect(1, 3, 2, 2);
  });
}

function chestMats(closed) {
  const wood = part => {
    const texture = makeChestWoodTex(part);
    if (closed) {
      const ctx = texture.image.getContext('2d');
      ctx.fillStyle = 'rgba(87, 96, 100, .64)';
      ctx.fillRect(1, 1, 14, 14);
    }
    return matte(texture, 0xffffff, { roughness: 1, metalness: 0 });
  };
  const bs = wood('body'), tp = wood('top'), ls = wood('lid');
  return {
    body: [bs, bs, tp, tp, bs, bs], lid: [ls, ls, tp, tp, ls, ls],
    latch: matte(makeChestLatchTex(), 0xffffff),
    inside: matte(null, 0x2a1a0c), insideFloor: matte(null, 0x1d120a), lidUnder: matte(null, 0x3a2614),
    gold: matte(null, 0xe8b42a), goldDark: matte(null, 0xc08e18),
  };
}

function treasureModel(M, phase, showFlag) {
  const g = new THREE.Group();
  const B = 1.08;
  const S = B * 14 / 16;          // chest footprint
  const T = B * 1.2 / 16;         // wall thickness
  const y0 = 0.012;               // sits on the grass, no pedestal
  const bodyH = B * 10 / 16;
  const lidH = B * 5 / 16;
  const bodyTop = y0 + bodyH;     // hinge height

  const add = (parent, geo, mat, x, y, z, name) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    if (name) m.name = name;
    parent.add(m);
    return m;
  };

  // hollow wooden body: floor + 4 walls, dark inside
  const body = new THREE.Group();
  body.name = 'base';
  const seam = B * 0.4 / 16;            // small gap under the lid so the seam reads
  const bh = bodyH - seam;
  const fl = add(body, new THREE.BoxGeometry(S, T, S), M.body, 0, y0 + T / 2, 0, 'bodyFloor');
  fl.receiveShadow = true;
  const wallH = bh - T;
  const wallY = y0 + T + wallH / 2;
  add(body, new THREE.BoxGeometry(S, wallH, T), M.body, 0, wallY, S / 2 - T / 2);
  add(body, new THREE.BoxGeometry(S, wallH, T), M.body, 0, wallY, -S / 2 + T / 2);
  add(body, new THREE.BoxGeometry(T, wallH, S - 2 * T), M.body, S / 2 - T / 2, wallY, 0);
  add(body, new THREE.BoxGeometry(T, wallH, S - 2 * T), M.body, -S / 2 + T / 2, wallY, 0);
  // dark inner lining: floor + inner faces, top just below the rim
  const lin = add(body, new THREE.BoxGeometry(S - 2 * T + 0.004, B * 0.3 / 16, S - 2 * T + 0.004), M.insideFloor, 0, y0 + T + B * 0.15 / 16, 0, 'inside');
  lin.castShadow = false;
  const lh = wallH - B * 0.3 / 16;
  const ly = y0 + T + B * 0.3 / 16 + lh / 2 - B * 0.25 / 16;
  const lt = 0.006;
  for (const [w, d, x, z] of [
    [S - 2 * T, lt, 0, S / 2 - T - lt / 2], [S - 2 * T, lt, 0, -S / 2 + T + lt / 2],
    [lt, S - 2 * T, S / 2 - T - lt / 2, 0], [lt, S - 2 * T, -S / 2 + T + lt / 2, 0]]) {
    const m = add(body, new THREE.BoxGeometry(w, lh, d), M.inside, x, ly, z);
    m.castShadow = false;
  }
  g.add(body);

  // hinged lid: pivot on the back top edge; lid extends forward (+z)
  const lidPivot = new THREE.Group();
  lidPivot.name = 'lid';
  lidPivot.position.set(0, bodyTop, -S / 2);
  add(lidPivot, new THREE.BoxGeometry(S, lidH, S), M.lid, 0, lidH / 2, S / 2, 'lidMesh');
  const under = add(lidPivot, new THREE.BoxGeometry(S - 2 * T, B * 0.2 / 16, S - 2 * T), M.lidUnder, 0, -B * 0.05 / 16, S / 2, 'lidUnder');
  under.castShadow = false;
  // gray iron latch on the lid front, hanging over the seam
  const latchH = B * 4 / 16, latchW = B * 2 / 16;
  add(lidPivot, new THREE.BoxGeometry(latchW, latchH, B * 1 / 16), M.latch, 0, B * 0.6 / 16, S + B * 0.5 / 16, 'lidLatch');
  g.add(lidPivot);

  lidPivot.rotation.x = -THREE.MathUtils.degToRad(phase === 'done' ? 100 : phase === 'progress' ? 38 : 0);
  const bits = phase === 'done' ? [
    [3, 2.2, -0.2, -0.08, 0.3], [2.4, 2, 0.02, 0.1, 0.1],
    [2.6, 3, 0.2, -0.05, 0.6], [2, 1.8, 0.06, -0.16, 1.1],
  ] : phase === 'progress' ? [[3, 2.2, 0.02, S / 2 - 0.16, 0]] : [];
  bits.forEach(([width, height, x, z, rotation], index) => {
    const w = width * B / 16, h = height * B / 16;
    add(g, new THREE.BoxGeometry(w, h, w), index % 2 ? M.goldDark : M.gold, x, bodyTop + h / 2 - 0.012, z).rotation.y = rotation;
  });
  if (showFlag) {
    add(g, new THREE.BoxGeometry(0.06, 1.25, 0.06), matte(null, 0xc0c0c0), 0.95, 0.62, -0.35);
    add(g, new THREE.BoxGeometry(0.46, 0.3, 0.06), new THREE.MeshBasicMaterial({ color: 0xff8a2b }), 1.19, 1.08, -0.35);
  }
  g.scale.setScalar(1.5);
  g.updateMatrixWorld(true);
  return g;
}

// Share each part across the visible instances and grow its buffer only when
// the viewport actually needs more room. Distant chapters have no GPU buffers.
function batch(scene, geometry, material, castShadow, receiveShadow, transform) {
  const matrix = new THREE.Matrix4();
  let mesh;
  return items => {
    if (!items.length) {
      if (mesh) mesh.visible = false;
      return;
    }
    if (!mesh || mesh.instanceMatrix.count < items.length) {
      if (mesh) { scene.remove(mesh); mesh.dispose(); }
      mesh = new THREE.InstancedMesh(geometry, material, THREE.MathUtils.ceilPowerOfTwo(items.length));
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
    }
    mesh.visible = true;
    mesh.count = items.length;
    items.forEach((item, i) => mesh.setMatrixAt(i, transform(matrix, item)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = null;
  };
}

function treasureBatches(scene) {
  const states = new Map();
  return levels => {
    for (const state of states.values()) state.items.length = 0;
    for (const level of levels) {
      const key = level.phase + (level.retry ? '-flag' : '');
      if (!states.has(key)) {
        const model = treasureModel(chestMats(level.phase === 'closed'), level.phase, level.retry > 0);
        const parts = [];
        model.traverse(child => {
          if (!child.isMesh) return;
          parts.push(batch(scene, child.geometry, child.material, child.castShadow, child.receiveShadow,
            (matrix, p) => matrix.makeTranslation(p.gx, 0, p.gz).multiply(child.matrixWorld)));
        });
        states.set(key, { parts, items: [] });
      }
      states.get(key).items.push(level);
    }
    for (const { parts, items } of states.values()) {
      for (const draw of parts) draw(items);
    }
  };
}

// A small compass to the left of the lid leaves the flag, selection arrow and
// character clear. It stays on the recommended chest even after walking away.
function addCompass(scene, level) {
  const map = pxCanvas(48, 48, g => {
    g.translate(24, 24);
    const disk = (radius, color) => {
      g.beginPath(); g.arc(0, 0, radius, 0, 2 * Math.PI);
      g.fillStyle = color; g.fill();
    };
    disk(23, '#123e38'); disk(21, '#bdffea'); disk(18, '#17574e');
    for (let i = 0; i < 4; i++) {
      g.fillStyle = '#bdffea'; g.fillRect(-1, -19, 2, 5);
      g.rotate(Math.PI / 2);
    }
    g.rotate(Math.PI / 4);
    for (const color of ['#ffe393', '#fffbed']) {
      g.beginPath(); g.moveTo(0, -16); g.lineTo(5, 0); g.lineTo(-5, 0);
      g.fillStyle = color; g.fill(); g.rotate(Math.PI);
    }
    disk(2, '#123e38');
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthWrite: false }));
  sprite.name = 'recommendedCompass';
  sprite.position.set(level.gx - .93, 2.03, level.gz + .28);
  sprite.scale.setScalar(.76);
  scene.add(sprite);
  return sprite;
}

export function makeMarker(scene) {
  const locateMarker = new THREE.Group();
  locateMarker.name = 'locateMarker';
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xfff1a8, transparent: true, opacity: 0.95, depthWrite: false });
  const ringEdge = new THREE.MeshBasicMaterial({ color: 0xff9d1c, transparent: true, opacity: 0.95, depthWrite: false });
  const locateRing = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.RingGeometry(1.95, 2.25, 48), ringEdge);
  const inner = new THREE.Mesh(new THREE.RingGeometry(2.02, 2.18, 48), ringMat);
  outer.rotation.x = -Math.PI / 2; inner.rotation.x = -Math.PI / 2;
  outer.position.y = 0.035; inner.position.y = 0.045;
  outer.renderOrder = 2; inner.renderOrder = 3;
  locateRing.add(outer, inner);
  locateMarker.add(locateRing);
  // downward pointer: blocky arrow (shaft + stepped head), unlit so it reads on any background
  const locateArrow = new THREE.Group();
  const aMat = new THREE.MeshBasicMaterial({ color: 0xffd23f });
  const aEdge = new THREE.MeshBasicMaterial({ color: 0x7a3e00 });
  const part = (w, h, d, x, y, z, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); locateArrow.add(m); return m; };
  part(0.46, 0.62, 0.22, 0, 0.95, 0, aEdge);
  part(0.34, 0.62, 0.24, 0, 0.95, 0, aMat);
  for (let i = 0; i < 3; i++) {
    const w = 0.92 - i * 0.26;
    part(w + 0.12, 0.22, 0.22, 0, 0.54 - i * 0.2, 0, aEdge);
    part(w, 0.2, 0.24, 0, 0.54 - i * 0.2, 0, aMat);
  }
  locateMarker.add(locateArrow);
  locateMarker.visible = false;
  scene.add(locateMarker);
  return (level, time) => {
    locateMarker.visible = Boolean(level);
    if (!level) return;
    locateMarker.position.set(level.gx, 0, level.gz);
    locateArrow.position.y = 2.35 + Math.sin(time * 0.0036) * 0.18;
    const scale = 1 + Math.sin(time * 0.0047) * 0.05;
    locateRing.scale.set(scale, 1, scale);
  };
}

export function buildWorld(scene, { levels, regions, size }) {
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0xc8dff0, 55, 140);
  const sun = new THREE.DirectionalLight(0xffffff, 1.35);
  sun.position.set(40, 55, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { near: 1, far: 160, left: -55, right: 55, top: 55, bottom: -55 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0003;
  const fill = new THREE.DirectionalLight(0xa0c8ff, 0.35);
  fill.position.set(-30, 20, -20);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x88aa66, 1.15), sun, sun.target, fill);

  const grass = makeGrassTex();
  grass.repeat.set(size / 10 + 2, size / 10 + 2);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(size + 20, size + 20), matte(grass));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.position.set(size / 2, 0, size / 2);
  scene.add(ground);
  const water = makeWaterTex(), dirt = makeDirtTex();
  water.repeat.set(4, 4);
  dirt.repeat.set(20, 20);
  for (const w of waters) {
    const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 24),
      matte(water, 0x8ec8d8, { roughness: 0.72, metalness: 0.08, transparent: true, opacity: 0.88 }));
    const shore = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.05, 24), matte(dirt, 0x8a7050));
    for (const mesh of [lake, shore]) {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(w.gx, mesh === lake ? 0.08 : 0.07, w.gz);
      mesh.scale.set(w.rx, w.rz, 1);
      scene.add(mesh);
    }
  }

  const cube = new THREE.BoxGeometry();
  const blocks = (material, shadow = true) => batch(scene, cube, material, shadow, shadow,
    (matrix, [x, y, z, w, h = w, d = w]) => matrix.makeScale(w, h, d).setPosition(x, y, z));
  const query = indexPoints(levels);
  const nearChest = (x, z, gap) => query(x - gap, z - gap, x + gap, z + gap)
    .some(l => (l.gx - x) ** 2 + (l.gz - z) ** 2 < gap ** 2);
  const bark = matte(makeBarkTex());
  const trunks = blocks(bark);
  const leaves = [[60, 140, 40], [72, 160, 48], [48, 120, 36], [90, 150, 50], [55, 130, 55]]
    .map(rgb => blocks(matte(makeLeafTex(rgb))));
  const forest = [];
  function tree(x, z, seed) {
    if (x < 4 || z < 4 || x > size - 4 || z > size - 4 || inWater(x, z) || nearChest(x, z, 3.3)) return;
    if (z > spawn.gz - 2 && z < spawn.gz + 14 && Math.abs(x - spawn.gx) < 6.5) return;
    const height = 3 + Math.floor(hash01(seed + 'h') * 3);
    forest.push({ gx: x, gz: z, seed, height, top: height * .7 + 2.25, visible: true,
      color: Math.floor(hash01(seed + 'lt') * leaves.length) });
  }
  function canopyFor({ gx, gz, height, seed }) {
    const canopy = [];
    for (let dy = 0; dy < 4; dy++) {
      const r = dy === 0 || dy === 3 ? 1 : 2;
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (dy < 2 && dx === 0 && dz === 0) continue;
        if (Math.abs(dx) === r && Math.abs(dz) === r && hash01(seed + 'c' + dy + dx + dz) > 0.55) continue;
        if (hash01(seed + 'skip' + dy + dx + dz) > 0.92) continue;
        canopy.push([gx + dx * .7, (height + dy - .3) * .7, gz + dz * .7, .7]);
      }
    }
    return canopy;
  }
  function drawForest(trees) {
    const wood = [], foliage = leaves.map(() => []);
    for (const t of trees) {
      if (!t.visible) continue;
      for (let i = 0; i < t.height; i++) wood.push([t.gx, (i + .5) * .7, t.gz, .7]);
      t.canopy ??= canopyFor(t);
      foliage[t.color].push(...t.canopy);
    }
    trunks(wood);
    leaves.forEach((draw, i) => draw(foliage[i]));
  }
  const area = size ** 2 / 160 ** 2;
  for (let i = 0; i < 240 * area; i++) tree(6 + hash01('tx' + i) * (size - 10), 6 + hash01('tz' + i) * (size - 10), 'tree' + i);
  regions.forEach((region, ci) => {
    const n = 18 + Math.floor(region.radius * .45);
    for (let i = 0; i < n; i++) {
      const angle = i / n * Math.PI * 2 + hash01('cr' + ci + i) * .2;
      const radius = region.radius + 3.2 + hash01('crr' + ci + i) * 5.5;
      tree(region.cx + Math.cos(angle) * radius, region.cz + Math.sin(angle) * radius, 'ring' + ci + '_' + i);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .08, 1.6, 6), bark);
    pole.position.set(region.cx, .8, region.cz);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(.18, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
    lamp.position.set(region.cx, 1.65, region.cz);
    scene.add(pole, lamp);
  });
  const rocks = blocks(matte(makeStoneTex()));
  const plants = [0x5d9c3b, 0x73b34c, 0xf2d38a, 0xe7b7c8, 0xf4f0e4, 0xff6b6b]
    .map(color => blocks(matte(null, color), false));
  const groundCover = [];
  for (let i = 0; i < 120 * area; i++) {
    const gx = 8 + hash01('rx' + i) * (size - 15), gz = 8 + hash01('rz' + i) * (size - 15);
    if (inWater(gx, gz) || nearChest(gx, gz, 1.5)) continue;
    groundCover.push({ gx, gz, side: .35 + hash01('rock' + i) * .35 });
  }
  for (let i = 0; i < 700 * area + 220; i++) {
    const near = i >= 700 && i < 920;
    const gx = (near ? 14 : 5) + hash01('gx' + i) * (near ? 32 : size - 10);
    const gz = (near ? 18 : 5) + hash01('gz' + i) * (near ? 32 : size - 10);
    if (inWater(gx, gz) || nearChest(gx, gz, 1.1)) continue;
    groundCover.push({ gx, gz, i });
  }
  function drawGround(items) {
    const stones = [], grass = plants.map(() => []);
    for (const { gx, gz, side, i } of items) {
      if (side) { stones.push([gx, side / 2, gz, side]); continue; }
      for (let j = 0; j < 3; j++) {
        const h = .18 + hash01('grass' + i + 'h' + j) * .16;
        grass[j % 2].push([gx + .12 * j, h / 2, gz + hash01('blade' + i + '-' + j) * .35, .1, h, .1]);
      }
      if (i % 9 === 0) grass[2 + i % 4].push([gx + .15, .32, gz + .1, .12]);
    }
    rocks(stones);
    plants.forEach((draw, i) => draw(grass[i]));
  }

  const recommended = levels.find(l => l.recommended && l.open);
  const compass = recommended && addCompass(scene, recommended);
  const queryGround = indexPoints(groundCover), queryForest = indexPoints(forest);
  const drawTreasures = treasureBatches(scene);
  let view;
  function nearby(x, z, aspect) {
    if (view && Math.abs(view.x - x) < 5 && Math.abs(view.z - z) < 5 && aspect === view.aspect) return view;
    // A 42° vertical field at this camera pitch reaches ~47 units behind
    // the player. Pad both ends for shadows and a few steps between updates.
    const bounds = [x - 12 - 26 * aspect, z - 58, x + 12 + 26 * aspect, z + 18];
    const visible = query(...bounds);
    drawTreasures(visible);
    drawGround(queryGround(...bounds));
    view = { x, z, aspect, levels: visible, trees: queryForest(...bounds) };
    return view;
  }
  return { nearby, query, drawForest, sun, compass, recommended };
}
