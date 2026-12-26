import * as THREE from './vendor/three.module.js';

// A single short, non-interactive flourish around the chest on returning from practice.
export function makeSparkles(scene, level, kind) {
  const count = kind === 'chapter' ? 12 : kind === 'breakthrough' ? 8 : 5;
  const group = new THREE.Group();
  group.position.set(level.gx, 0, level.gz);
  const star = new THREE.Shape();
  star.moveTo(0, 1);
  for (const [x, y] of [[.22, .26], [.8, 0], [.22, -.26], [0, -1], [-.22, -.26], [-.8, 0], [-.22, .26]]) {
    star.lineTo(x, y);
  }
  const geometry = new THREE.ShapeGeometry(star);
  const gold = new THREE.MeshBasicMaterial({ color: 0xffd339 });
  const white = new THREE.MeshBasicMaterial({ color: 0xffffdc });
  for (let i = 0; i < count; i++) group.add(new THREE.Mesh(geometry, i % 2 ? gold : white));
  scene.add(group);
  return (elapsed, playing) => {
    const t = elapsed / (900 + count * 60);
    if (!playing || t >= 1) {
      group.removeFromParent();
      geometry.dispose(); gold.dispose(); white.dispose();
      return false;
    }
    group.children.forEach((spark, i) => {
      const a = (i + .5) * 2 * Math.PI / count;
      const phase = Math.max(0, (t - i * .018) / (1 - i * .018));
      const r = .68 + 1.22 * phase;
      spark.position.set(r * Math.cos(a), 1.2 + phase * (2.1 - phase) + .48 * Math.sin(a), 1 + .2 * Math.sin(a));
      spark.scale.setScalar((.13 + .05 * (i % 2)) * Math.sin(phase * Math.PI));
      spark.rotation.x = -.49;
      spark.rotation.z = phase * Math.PI;
    });
    return true;
  };
}
