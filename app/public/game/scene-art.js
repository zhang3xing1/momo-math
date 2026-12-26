import { drawGirl, girlSole, stride } from './girl-pixels.js';
import { daylight } from './daylight.js';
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
  return pxCanvas(96, 96, (g, w, h) => {
    // Periodic, broad patches of clover keep the distant grass quiet. The
    // shorter flecks share the same palette as the upright blades nearby.
    const colors = ['#73aa58', '#7bb259', '#81b85d', '#89bd61', '#93c467'];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = 2 * Math.PI * x / w, v = 2 * Math.PI * y / h;
      const patch = Math.sin(u + 2 * v) + Math.cos(3 * u - v) + .5 * Math.sin(6 * u + 5 * v);
      const speck = hash01('meadow' + (y * w + x));
      g.fillStyle = colors[Math.round(1.5 + patch * .6 + speck)];
      g.fillRect(x, y, 1, 1);
    }
    for (let i = 0; i < 130; i++) {
      const x = Math.floor(hash01('fleck-x' + i) * w), y = Math.floor(hash01('fleck-y' + i) * h);
      g.fillStyle = i % 3 ? '#6da551' : '#a8cd6a';
      g.fillRect(x, y, 2, 1);
      g.fillRect(x + 2, y - 1, 1, 1);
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
  return function paint({ gx, gz, facing, moving, frame }, gesture = 0) {
    sprite.position.set(gx, 0, gz);
    const phase = moving ? Math.floor(frame / 4) % stride.length : -1;
    if (moving) gesture = 0;
    const pose = facing + phase + ':' + gesture;
    if (pose === previousPose) return;
    previousPose = pose;
    girlCtx.clearRect(0, 0, girlCanvas.width, girlCanvas.height);
    drawGirl(girlCtx, facing, phase, gesture);
    girlTex.needsUpdate = true;
  };
}

function makeChestWoodTex(part, closed) {
  // Carry the two leather straps across the lid and front without extra meshes.
  const top = part === 'top', height = top ? 24 : part === 'lid' ? 9 : 15;
  return pxCanvas(24, height, g => {
    const rect = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
    const wood = ['#c87b41', '#e39852', '#d68848'];
    rect(0, 0, 24, height, '#49291f');
    for (let y = 1; y < height - 1; y++) {
      const joint = y % 6;
      const shade = joint === 0 ? '#985027' : joint === 1 ? '#f4b665' : wood[Math.floor(y / 6) % 3];
      rect(1, y, 22, 1, shade);
      if (joint > 1) rect(1 + Math.floor(hash01(part + y) * 18), y, 4, 1, '#b56832');
    }
    for (const x of [4, 17]) {
      rect(x, 0, 3, height, '#48271f');
      rect(x + 1, 1, 1, height - 2, '#935232');
      for (const y of [2, height - 3]) rect(x + 1, y, 1, 1, '#ffdb80');
    }
    for (const x of [1, 20]) {
      for (const y of top ? [1, height - 4] : [part === 'lid' ? 1 : height - 4]) {
        rect(x, y, 3, 3, '#be7735');
        rect(x, y, 3, 1, '#ffe497');
        rect(x + 1, y + 1, 1, 1, '#663623');
      }
    }
    if (closed) rect(0, 0, 24, height, 'rgba(83, 98, 111, .76)');
  });
}

function chestMats(closed) {
  const wood = part => matte(makeChestWoodTex(part, closed));
  const body = wood('body'), top = wood('top'), lid = wood('lid');
  const latch = pxCanvas(8, 12, g => {
    g.fillStyle = '#42241a'; g.fillRect(0, 0, 8, 12);
    g.fillStyle = closed ? '#a9b9c4' : '#ebac46'; g.fillRect(1, 1, 6, 10);
    g.fillStyle = closed ? '#e4ecf1' : '#ffeda3'; g.fillRect(1, 1, 6, 2);
    g.fillStyle = '#43271f'; g.fillRect(2, 4, 4, 3); g.fillRect(3, 7, 2, 2);
  });
  return {
    body, lid: [lid, lid, top, top, lid, lid], latch: matte(latch),
    handle: matte(null, closed ? 0x303941 : 0x552d1f),
    inside: matte(null, 0x46271c), insideFloor: matte(null, 0x30211f), lidUnder: matte(null, 0x216154),
    gold: matte(null, 0xffd04c), goldDark: matte(null, 0xe28e2c),
  };
}

// A notched fabric pennant. Transparent pixels leave a gap in its shadow too.
function retryPennant() {
  const map = pxCanvas(20, 12, g => {
    for (let y = 0; y < 12; y++) {
      const width = 20 - Math.min(y, 11 - y);
      g.fillStyle = '#9f3d1a'; g.fillRect(0, y, width, 1);
      if (y > 0 && y < 11) {
        g.fillStyle = y === 1 ? '#ffbc57' : '#ff7b21'; g.fillRect(1, y, width - 2, 1);
        g.fillStyle = '#e95818'; g.fillRect(4, y, 2, 1);
      }
    }
    g.fillStyle = '#fff0ad';
    for (const y of [2, 5, 8]) g.fillRect(2, y, 1, 2);
  });
  return new THREE.MeshBasicMaterial({ map, alphaTest: .5, side: THREE.DoubleSide });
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
  // A single stepped leather grip moves with the hinge.
  const grip = new THREE.Shape();
  grip.moveTo(-.2, 0);
  for (const [x, y] of [[-.2, .11], [-.15, .11], [-.15, .15], [.15, .15], [.15, .11],
    [.2, .11], [.2, 0], [.12, 0], [.12, .075], [-.12, .075], [-.12, 0]]) grip.lineTo(x, y);
  add(lidPivot, new THREE.ExtrudeGeometry(grip, { depth: .09, bevelEnabled: false }), M.handle,
    0, lidH, S / 2 - .045, 'leatherGrip');
  const latchH = B * 4.5 / 16, latchW = B * 3 / 16;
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
    add(g, new THREE.BoxGeometry(.06, 1.35, .06), matte(null, 0x784529), .84, .675, -.35);
    add(g, new THREE.PlaneGeometry(.56, .34, 8, 1), retryPennant(), 1.12, 1.1, -.31, 'pennant');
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
  // Only the progress-with-retry batch carries flags. Deform its shared
  // strip briefly in a breeze, leaving every pole and instance matrix fixed.
  let cloth, flagLocations = [], previous = -1;
  function breeze(elapsed, player, reduce) {
    if (!cloth) return false;
    const t = elapsed % 13000 - 750;
    const frame = reduce || t < 0 || t >= 2000 || !flagLocations.some(level =>
      Math.hypot(level.gx - player.gx, level.gz - player.gz) < 13) ? -1 : Math.floor(t / 125);
    if (frame === previous) return false;
    previous = frame;
    const points = cloth.attributes.position;
    const strength = frame < 0 ? 0 : Math.sin(Math.PI * frame / 16);
    for (let i = 0; i < points.count; i++) {
      const u = cloth.attributes.uv.getX(i);
      const wave = !u || !strength ? 0 : u * strength * Math.sin(5 * u - frame * .55);
      points.setY(i, (cloth.attributes.uv.getY(i) - .5) * .34 + wave * .04);
      points.setZ(i, wave * .075);
    }
    points.needsUpdate = true;
    return true;
  }
  function draw(levels) {
    for (const state of states.values()) state.items.length = 0;
    for (const level of levels) {
      const key = level.phase + (level.retry ? '-flag' : '');
      if (!states.has(key)) {
        const model = treasureModel(chestMats(level.phase === 'closed'), level.phase, level.retry > 0);
        const parts = [];
        model.traverse(child => {
          if (!child.isMesh) return;
          if (child.name === 'pennant') cloth = child.geometry;
          parts.push(batch(scene, child.geometry, child.material, child.castShadow, child.receiveShadow,
            (matrix, p) => matrix.makeTranslation(p.gx, 0, p.gz).multiply(child.matrixWorld)));
        });
        states.set(key, { parts, items: [] });
      }
      states.get(key).items.push(level);
    }
    flagLocations = states.get('progress-flag')?.items ?? [];
    for (const { parts, items } of states.values()) {
      for (const draw of parts) draw(items);
    }
  }
  return { draw, breeze };
}

// A small compass to the left of the lid leaves the flag, selection arrow and
// character clear. It stays on the recommended chest even after walking away.
function addCompass(scene, level) {
  const map = pxCanvas(48, 48, g => {
    // A brass lanyard loop, bevelled bezel and two-tone enamel needle.
    g.translate(24, 6);
    const disk = (radius, color) => {
      g.beginPath(); g.arc(0, 0, radius, 0, 2 * Math.PI);
      g.fillStyle = color; g.fill();
    };
    disk(6, '#4b311d'); disk(4, '#ffdd88'); disk(2, '#5d3925');
    g.translate(0, 20);
    disk(22, '#422c23'); disk(20, '#e6a851'); disk(18, '#fff1a9'); disk(16, '#13564f');
    for (let i = 0; i < 8; i++) {
      g.fillStyle = '#c8f4da'; g.fillRect(-1, -16, 2, i % 2 ? 2 : 4);
      g.rotate(Math.PI / 4);
    }
    g.rotate(Math.PI / 4);
    for (const color of ['#ff7141', '#fffbed']) {
      g.beginPath(); g.moveTo(0, -15); g.lineTo(5, 0); g.lineTo(-5, 0);
      g.fillStyle = color; g.fill(); g.rotate(Math.PI);
    }
    disk(4, '#352b24'); disk(2, '#ffdb87');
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
  locateArrow.name = 'locateArrow';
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
    // The standing lid projects above its world height. Keep the pointer
    // clear of it, with the top still below the map label at y=4.
    const wave = Math.sin(time * .0036);
    const done = level.phase === 'done', partial = level.phase === 'progress';
    locateArrow.scale.setScalar(done ? .52 : partial ? .85 : 1);
    locateArrow.position.y = done ? 3.15 + wave * .05 : partial ? 2.68 + wave * .13 : 2.35 + wave * .18;
    const scale = 1 + Math.sin(time * 0.0047) * 0.05;
    locateRing.scale.set(scale, 1, scale);
  };
}

// One butterfly makes a short loop over an actual flower. Keep the wings
// hinged at the body and leave the scene completely still between visits.
function gardenVisitor(scene, queryGround) {
  const butterfly = new THREE.Group();
  butterfly.name = 'meadowButterfly';
  butterfly.visible = false;
  const texture = pxCanvas(7, 10, ctx => {
    const palette = ['#254869', '#3d9ad0', '#8ceafd', '#fff9d6'];
    ['....000', '..00130', '.012210', '0112110', '011100.', '0100...', '01210..', '02130..', '.000...', '...0...']
      .forEach((line, y) => [...line].forEach((c, x) => {
        if (c === '.') return;
        ctx.fillStyle = palette[c];
        ctx.fillRect(x, y, 1, 1);
      }));
  });
  const wing = new THREE.PlaneGeometry(.29, .415).rotateX(-Math.PI / 2).translate(.145, 0, 0);
  const material = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, alphaTest: .5 });
  const left = new THREE.Mesh(wing, material), right = new THREE.Mesh(wing, material);
  left.scale.x = -1;
  butterfly.add(left, right, new THREE.Mesh(new THREE.BoxGeometry(.045, .04, .28),
    new THREE.MeshBasicMaterial({ color: 0x243d50 })));
  scene.add(butterfly);

  let flower, previous = -1;
  return (elapsed, { gx, gz }, reducedMotion) => {
    const t = elapsed % 22000 - 2500;
    const frame = reducedMotion || t < 0 || t >= 4000 ? -1 : Math.floor(t / 125);
    if (frame === previous) return false;
    previous = frame;
    if (frame < 0) {
      const changed = butterfly.visible;
      butterfly.visible = false;
      flower = null;
      return changed;
    }
    if (!flower) {
      flower = queryGround(gx - 6, gz - 7, gx + 6, gz + 4)
        .find(p => p.flower && Math.abs(p.gx - gx) > 2);
      if (!flower) return false;
    }
    const arc = frame * Math.PI / 31, lift = Math.sin(arc);
    left.rotation.z = -(right.rotation.z = frame % 2 ? 1.16 : .27);
    butterfly.rotation.y = -2 * arc;
    butterfly.position.set(flower.gx + 1.3 * lift ** 2, .55 + lift * (1 + .18 * Math.sin(6 * arc)),
      flower.gz - .72 * Math.sin(2 * arc));
    butterfly.visible = true;
    return true;
  };
}

export function buildWorld(scene, { levels, regions, size }) {
  const light = daylight(new Date().getHours());
  scene.background = new THREE.Color(light.sky);
  scene.fog = new THREE.Fog(0xc8dff0, 55, 140);
  const sun = new THREE.DirectionalLight(light.sun, 1.35);
  sun.position.set(40, 55, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { near: 1, far: 160, left: -55, right: 55, top: 55, bottom: -55 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0003;
  const fill = new THREE.DirectionalLight(0xa0c8ff, 0.35);
  fill.position.set(-30, 20, -20);
  scene.add(new THREE.HemisphereLight(light.fill, 0x88aa66, 1.15), sun, sun.target, fill);

  const grass = makeGrassTex();
  grass.repeat.set((size + 20) / 30, (size + 20) / 30);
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
    const shore = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.05, 24), matte(dirt, 0xfff2da));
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
  const leaves = [[57, 139, 68], [96, 163, 64], [52, 121, 62], [118, 158, 58], [64, 134, 83]]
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
  });
  // The old chapter posts carry hooded lanterns, batched across all clearings.
  const fixtures = [], panes = [];
  for (const { cx, cz } of regions) {
    fixtures.push([cx, .69, cz, .12, 1.38, .12], [cx, .14, cz, .22, .28, .22],
      [cx, 1.36, cz, .4, .09, .4], [cx, 1.8, cz, .5, .09, .5], [cx, 1.9, cz, .3, .13, .3]);
    panes.push([cx, 1.58, cz, .31, .36, .31]);
  }
  blocks(matte(null, 0x71412e))(fixtures);
  blocks(new THREE.MeshBasicMaterial({ color: light.lamp }), false)(panes);
  const rocks = blocks(matte(makeStoneTex()));
  const plants = [0x4f913f, 0xa2cb53, 0xffce44, 0xffbda7, 0xfffae3, 0xe0ccff]
    .map(color => blocks(matte(null, color), false));
  const groundCover = [];
  for (let i = 0; i < 120 * area; i++) {
    const gx = 8 + hash01('rx' + i) * (size - 15), gz = 8 + hash01('rz' + i) * (size - 15);
    if (inWater(gx, gz) || nearChest(gx, gz, 1.5)) continue;
    groundCover.push({ gx, gz, side: .35 + hash01('rock' + i) * .35 });
  }
  for (let i = 0; i < 700 * area + 220; i++) {
    const near = i >= 700 && i < 920;
    const gx = (near ? 14 : 5) + hash01('x' + i + 'meadow') * (near ? 32 : size - 10);
    const gz = (near ? 18 : 5) + hash01('z' + i + 'meadow') * (near ? 32 : size - 10);
    if (inWater(gx, gz, .45) || nearChest(gx, gz, 1.55) || Math.hypot(gx - spawn.gx, gz - spawn.gz) < 1) continue;
    const flower = i % (near ? 12 : 4) === 0;
    groundCover.push({ gx, gz, i, flower });
  }
  function drawGround(items) {
    const stones = [], grass = plants.map(() => []);
    for (const { gx, gz, side, i, flower } of items) {
      if (side) {
        stones.push([gx, side * .27, gz, side, side * .54, side * .8],
          [gx + side * .72, side * .11, gz + side * .3, side * .35, side * .22, side * .4]);
        continue;
      }
      for (let j = 0; j < 3; j++) {
        const h = .12 + hash01('grass' + i + 'h' + j) * .15;
        grass[j % 2].push([gx + .14 * (j - 1), h / 2, gz + hash01('blade' + i + '-' + j) * .28, .1, h, .1]);
      }
      if (flower) {
        const petals = grass[3 + Math.floor(hash01(i + ':petals') * 3)];
        for (let j = 0; j < 2; j++) {
          const x = gx - .31 * j, z = gz + .2 * j, y = .42 - .15 * j;
          grass[0].push([x, y / 2, z, .05, y, .05]);
          petals.push([x, y, z, .29, .085, .11], [x, y, z, .11, .085, .29]);
          grass[2].push([x, y + .055, z, .105, .07, .105]);
        }
      }
    }
    rocks(stones);
    plants.forEach((draw, i) => draw(grass[i]));
  }

  const recommended = levels.find(l => l.recommended && l.open);
  const compass = recommended && addCompass(scene, recommended);
  const queryGround = indexPoints(groundCover), queryForest = indexPoints(forest);
  const treasures = treasureBatches(scene);
  const visit = gardenVisitor(scene, queryGround);
  function ambience(elapsed, player, reduce) {
    const flutter = visit(elapsed, player, reduce);
    return treasures.breeze(elapsed, player, reduce) || flutter;
  }
  let view;
  function nearby(x, z, aspect) {
    if (view && Math.abs(view.x - x) < 5 && Math.abs(view.z - z) < 5 && aspect === view.aspect) return view;
    // A 42° vertical field at this camera pitch reaches ~47 units behind
    // the player. Pad both ends for shadows and a few steps between updates.
    const bounds = [x - 12 - 26 * aspect, z - 58, x + 12 + 26 * aspect, z + 18];
    const visible = query(...bounds);
    treasures.draw(visible);
    drawGround(queryGround(...bounds));
    view = { x, z, aspect, levels: visible, trees: queryForest(...bounds) };
    return view;
  }
  return { nearby, query, drawForest, sun, compass, recommended, ambience };
}
