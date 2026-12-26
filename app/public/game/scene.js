import * as THREE from './vendor/three.module.js';
import { EffectComposer } from './vendor/addons/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/addons/postprocessing/UnrealBloomPass.js';
import { inWater, layoutWorld, spawn, standSpot } from './scene-layout.js';
import { buildWorld, makeGirl, makeMarker } from './scene-art.js';
import { makeCollie } from './pet-art.js';
import { createPet } from './pet-trail.js';
import { facingBetween } from './direction.js';
import { idlePose } from './companion-idle.js';
import { makeSparkles } from './sparkles.js';

const directions = new Map([
  ['arrowup', [0, -1]], ['w', [0, -1]], ['arrowdown', [0, 1]], ['s', [0, 1]],
  ['arrowleft', [-1, 0]], ['a', [-1, 0]], ['arrowright', [1, 0]], ['d', [1, 0]],
]);

const clamp = (value, size) => Math.min(size, Math.max(2, value));

// Resolve each axis in turn so a diagonal can slide along the shore or map edge.
export function stepOnMap(from, dx, dz, size) {
  let gx = clamp(from.gx + dx, size), gz = clamp(from.gz + dz, size);
  if (inWater(gx, from.gz)) gx = from.gx;
  if (inWater(gx, gz)) gz = from.gz;
  return { gx, gz };
}

function disposeScene(scene) {
  const resources = new Set();
  scene.traverse(node => {
    if (node.isInstancedMesh) resources.add(node);
    if (node.geometry) resources.add(node.geometry);
    if (node.shadow) resources.add(node.shadow);
    if (!node.material) return;
    for (const material of [node.material].flat()) {
      if (material.map) resources.add(material.map);
      resources.add(material);
    }
  });
  for (const resource of resources) resource.dispose();
  scene.clear();
}

// Camera direction is fixed. Check only trees between the camera and nearby
// subjects, and only after movement, selection or a change of viewport.
function updateTrees(trees, camera, player, selected, levels) {
  const { x, y, z } = camera.position;
  const subjects = [player];
  for (const level of levels) {
    if (level === selected || level.recommended || (Math.abs(level.gx - x) < 20 && level.gz > z - 30 && level.gz < z)) subjects.push(level);
  }
  let changed = false;
  for (const tree of trees) {
    const tx = tree.gx, tz = tree.gz;
    const blocked = tz < z + 2 && Math.abs(tx - x) < 23 && subjects.some(subject => {
      const radius = subject === selected || subject === player || subject.recommended ? 3.8 : 2.3;
      if ((tx - subject.gx) ** 2 + (tz - subject.gz) ** 2 < radius ** 2) return true;
      if (tz < subject.gz || tz > z) return false;
      const t = (z - tz) / (z - subject.gz);
      return y * (1 - t) < tree.top + 1 && Math.abs(tx - (x + (subject.gx - x) * t)) < radius;
    });
    if (tree.visible === blocked) { tree.visible = !blocked; changed = true; }
  }
  return changed;
}

export function createScene(container, { levels, chapters, onFocus, onEnter, onError, celebration }) {
  const world = layoutWorld(chapters, levels);
  const byId = new Map(world.levels.map(level => [level.id, level]));
  const player = { ...spawn, facing: 'nw', moving: false, frame: 0 };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  const companion = createPet(player, camera);
  const events = new AbortController();
  const keys = new Set();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  let observer, composer, bloom, paintGirl, collie, mark, terrain, view;
  let focus, near, target, lastAnchor, lastId, lastFrame = 0, raf, disposed = false;
  let width = 0, height = 0, dirty = true, compassVisible = false;
  let activeMs = 0, restingMs = 0, sampledAt = 0, lastPose = idlePose(0), sparkle;

  function destroy() {
    if (disposed) return;
    disposed = true;
    events.abort();
    observer?.disconnect();
    cancelAnimationFrame(raf);
    bloom?.materialHighPassFilter.dispose();
    bloom?.dispose();
    composer?.dispose();
    disposeScene(scene);
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  }

  function fail(error) {
    if (disposed) return;
    destroy();
    onError(error);
  }

  function resize() {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    if (width === w && height === h) return;
    width = w; height = h;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    composer?.setSize(width, height);
    bloom?.setSize(Math.max(32, width / 4), Math.max(32, height / 4));
    dirty = true;
  }

  function aim() {
    const x = focus ? (focus.gx + player.gx) / 2 : player.gx;
    const z = focus ? (focus.gz + player.gz) / 2 : player.gz;
    const before = view;
    view = terrain.nearby(x, z, camera.aspect);
    near = focus;
    if (!focus) {
      let best = 9;
      for (const level of view.levels) {
        const d = (level.gx - player.gx) ** 2 + (level.gz - player.gz) ** 2;
        if (d < best) { near = level; best = d; }
      }
    }
    camera.position.set(x, 9, z + 14.43);
    camera.lookAt(x, .9, z);
    camera.updateMatrixWorld();
    if (terrain.compass) {
      const p = terrain.compass.position.clone().project(camera);
      compassVisible = Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1;
    }
    const { sun } = terrain;
    if (Math.hypot(x - sun.target.position.x, z - sun.target.position.z) > 30) {
      sun.target.position.set(x, 0, z);
      sun.position.set(x + 40, 55, z + 20);
      renderer.shadowMap.needsUpdate = true;
    }
    if (updateTrees(view.trees, camera, player, near, view.levels) || before !== view) {
      terrain.drawForest(view.trees);
      renderer.shadowMap.needsUpdate = true;
    }
    let anchor = null;
    if (near) {
      const p = new THREE.Vector3(near.gx, focus ? 4 : 2.75, near.gz).project(camera);
      anchor = { x: Math.round((1 + p.x) * width / 2), y: Math.round((1 - p.y) * height / 2) };
    }
    if (lastId !== near?.id || lastAnchor?.x !== anchor?.x || lastAnchor?.y !== anchor?.y) {
      lastId = near?.id;
      lastAnchor = anchor;
      onFocus(near ?? null, anchor);
    }
  }

  function stop() {
    keys.clear();
    target = null;
    player.moving = false;
    restingMs = 0;
    dirty = true;
  }

  function locate(id) {
    const level = byId.get(id);
    if (!level || disposed) return false;
    stop();
    focus = level;
    const { gx, gz } = level;
    Object.assign(player, standSpot(level, terrain.query(gx - 9, gz - 9, gx + 9, gz + 9)));
    aim();
    player.facing = facingBetween(player, level, camera);
    companion.reset();
    return true;
  }

  const blocked = () => container.closest('[inert]') || document.hidden;
  function keydown(event) {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
        blocked() || event.target.closest?.('input, button, select, textarea, a, [contenteditable], dialog')) return;
    const key = event.key.toLowerCase();
    if (key === 'enter' && near?.open && !event.repeat) {
      event.preventDefault();
      stop();
      onEnter(near.id);
    } else if (directions.has(key)) {
      event.preventDefault();
      if (keys.has(key)) return;
      target = focus = null;
      keys.add(key);
      dirty = true;
    }
  }

  function click(event) {
    if (blocked() || !view) return;
    canvas.focus({ preventScroll: true });
    const rect = canvas.getBoundingClientRect();
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(2 * (event.clientX - rect.left) / rect.width - 1,
      1 - 2 * (event.clientY - rect.top) / rect.height), camera);
    if (compassVisible && raycaster.intersectObject(terrain.compass).length) return locate(terrain.recommended.id);
    const ray = raycaster.ray;
    const box = new THREE.Box3(), hit = new THREE.Vector3();
    let closest, distance = Infinity;
    for (const level of view.levels) {
      box.min.set(level.gx - .76, 0, level.gz - .76);
      box.max.set(level.gx + .76, level.phase === 'done' ? 2.45 : level.phase === 'progress' ? 2.25 : 1.55, level.gz + .76);
      if (ray.intersectBox(box, hit) && hit.distanceToSquared(ray.origin) < distance) {
        distance = hit.distanceToSquared(ray.origin);
        closest = level;
      }
    }
    if (closest) return locate(closest.id);
    if (!ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0)), hit) || inWater(hit.x, hit.z)) return;
    keys.clear();
    focus = null;
    target = { gx: clamp(hit.x, world.size), gz: clamp(hit.z, world.size) };
    dirty = true;
  }

  function move(dt) {
    let dx = 0, dz = 0;
    for (const key of keys) {
      const [x, z] = directions.get(key);
      dx += x; dz += z;
    }
    if (target) { dx = target.gx - player.gx; dz = target.gz - player.gz; }
    const distance = Math.hypot(dx, dz);
    const step = distance < .03 ? 0 : Math.min(6.6 * dt / 1000, distance) / distance;
    const next = step ? stepOnMap(player, dx * step, dz * step, world.size) : player;
    if (next.gx === player.gx && next.gz === player.gz) {
      // Keep held keys, even when two cancel each other or a bank blocks one.
      target = null;
      if (player.moving) dirty = true;
      player.moving = false;
      return;
    }
    const previous = { gx: player.gx, gz: player.gz, facing: player.facing };
    Object.assign(player, next);
    player.moving = true;
    player.frame += dt * .06;
    dirty = true;
    return previous;
  }

  function tick(time) {
    try {
      const dt = Math.max(1, Math.min(60, time - lastFrame));
      lastFrame = time;
      if (blocked()) {
        if (target || keys.size || player.moving) stop();
      } else {
        const previous = move(dt);
        const reduce = reducedMotion.matches;
        activeMs += dt;
        restingMs = reduce || player.moving ? 0 : restingMs + dt;
        if (dirty) {
          aim();
          if (previous) player.facing = facingBetween(previous, player, camera);
          companion.follow(dt);
        }
        // Idle gestures never advance the trail, retarget the camera or rebuild terrain.
        let redraw = dirty;
        if (dirty || (!reduce && activeMs - sampledAt >= 125)) {
          sampledAt = activeMs;
          const pose = idlePose(restingMs);
          if (dirty || pose !== lastPose) {
            paintGirl(player, pose.girl);
            collie.paint(companion.pet, pose.pet);
            lastPose = pose;
            redraw = true;
          }
          if (terrain.ambience(activeMs, player, reduce)) redraw = true;
        }
        if (sparkle) {
          if (!sparkle(activeMs, !reduce && focus?.id === celebration.id)) sparkle = null;
          redraw = true;
        }
        if (redraw || ((focus || compassVisible) && !reduce)) {
          mark(focus, reduce ? 0 : activeMs);
          if (terrain.compass) terrain.compass.scale.setScalar(.76 + (reduce ? 0 : .05 * Math.sin(activeMs * .003)));
          if (composer) composer.render();
          else renderer.render(scene, camera);
          dirty = false;
        }
      }
      if (!disposed) raf = requestAnimationFrame(tick);
    } catch (error) { fail(error); }
  }

  try {
    canvas.style.display = 'block';
    canvas.style.width = canvas.style.height = '100%';
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', '方块地图，方向键移动，回车进入可练的关卡');
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.BasicShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    container.append(canvas);
    terrain = buildWorld(scene, world);
    if (celebration && !reducedMotion.matches && byId.has(celebration.id)) {
      sparkle = makeSparkles(scene, byId.get(celebration.id), celebration.kind);
    }
    paintGirl = makeGirl(scene);
    collie = makeCollie(scene);
    collie.ready.then(() => { if (!disposed) dirty = true; });
    mark = makeMarker(scene);
    resize();
    if (renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float')) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(width, height), .12, .3, .9);
      composer.addPass(bloom);
      bloom.setSize(Math.max(32, width / 4), Math.max(32, height / 4));
    }
    const listen = (node, name, callback) => node.addEventListener(name, callback, { signal: events.signal });
    listen(canvas, 'webglcontextlost', fail);
    listen(canvas, 'click', click);
    listen(window, 'keydown', keydown);
    listen(window, 'keyup', event => keys.delete(event.key.toLowerCase()));
    listen(window, 'blur', stop);
    listen(document, 'visibilitychange', stop);
    listen(window, 'resize', resize);
    listen(reducedMotion, 'change', () => { dirty = true; });
    if (window.ResizeObserver) {
      observer = new ResizeObserver(resize);
      observer.observe(container);
    }
    raf = requestAnimationFrame(tick);
  } catch (error) {
    destroy();
    throw error;
  }
  return { locate, destroy };
}
