import { facingBetween } from './direction.js';
import { inWater } from './scene-layout.js';

const GAP = 2.1;

// Keep only the unwalked part of the trail. Chests can occlude both sprites,
// but never prevent the dog from following a path the player already took.
export function createPet(player, camera) {
  const pet = {};
  const trail = [];
  function reset() {
    const { gx, gz, facing } = player;
    const offset = facing.length === 2 ? GAP / Math.SQRT2 : GAP;
    const dx = facing.includes('e') ? -offset : facing.includes('w') ? offset : 0;
    const dz = facing.includes('s') ? -offset : facing.includes('n') ? offset : 0;
    pet.gx = gx + dx;
    pet.gz = gz + dz;
    Object.assign(pet, { facing, moving: false, frame: 0 });
    // Some stand spots face away from a lake. Start on the dry side instead.
    if (inWater(pet.gx, pet.gz)) {
      pet.gx = gx - dx;
      pet.gz = gz - dz;
      pet.facing = facingBetween(pet, player, camera);
    }
    trail.length = 0;
    trail.push({ gx, gz });
  }

  function follow(dt) {
    const last = trail.at(-1);
    let distance = Math.hypot(player.gx - last.gx, player.gz - last.gz);
    if (!distance) {
      pet.moving = false;
      return;
    }
    trail.push({ gx: player.gx, gz: player.gz });
    const previous = { gx: pet.gx, gz: pet.gz, facing: pet.facing };
    // Spend exactly the distance just walked, including across corners.
    while (distance > 0) {
      const next = trail[0];
      const dx = next.gx - pet.gx, dz = next.gz - pet.gz;
      const length = Math.hypot(dx, dz);
      if (distance < length) {
        pet.gx += dx * distance / length;
        pet.gz += dz * distance / length;
        break;
      }
      pet.gx = next.gx;
      pet.gz = next.gz;
      distance -= length;
      trail.shift();
    }
    pet.facing = facingBetween(previous, pet, camera);
    pet.moving = true;
    pet.frame += dt * .06;
  }
  reset();
  return { pet, reset, follow };
}
