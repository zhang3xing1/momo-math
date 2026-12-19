import { Vector3 } from './vendor/three.module.js';

const facings = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
const start = new Vector3(), end = new Vector3();

// Project both positions with one camera to exclude camera motion. Convert
// normalized coordinates to screen proportions, with positive y pointing down.
export function facingBetween(from, to, camera) {
  let dx = to.gx - from.gx, dy = to.gz - from.gz;
  if (Math.hypot(dx, dy) < 1e-6) return from.facing;
  if (camera) {
    start.set(from.gx, 0, from.gz).project(camera);
    end.set(to.gx, 0, to.gz).project(camera);
    dx = (end.x - start.x) * camera.aspect;
    dy = start.y - end.y;
  }
  const octant = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return facings[(octant + 8) % 8];
}
