const GAP = 2.1;

// Keep only the unwalked part of the trail. Chests can occlude both sprites,
// but never prevent the dog from following a path the player already took.
export function createPet(player) {
  const pet = {};
  const trail = [];
  function reset() {
    const { gx, gz, facing } = player;
    const offset = GAP / Math.SQRT2;
    pet.gx = gx + (facing.endsWith('e') ? -offset : offset);
    pet.gz = gz + (facing.startsWith('s') ? -offset : offset);
    Object.assign(pet, { facing, moving: false, frame: 0 });
    trail.length = 0;
    trail.push({ gx, gz });
  }

  function follow(dt) {
    const last = trail.at(-1);
    let distance = Math.hypot(player.gx - last.gx, player.gz - last.gz);
    if (!distance) {
      pet.moving = false;
      pet.facing = player.facing;
      return;
    }
    trail.push({ gx: player.gx, gz: player.gz });
    const x = pet.gx, z = pet.gz;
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
    const ns = Math.abs(pet.gz - z) < 1e-6 ? pet.facing[0] : pet.gz > z ? 's' : 'n';
    const ew = Math.abs(pet.gx - x) < 1e-6 ? pet.facing[1] : pet.gx > x ? 'e' : 'w';
    pet.facing = ns + ew;
    pet.moving = true;
    pet.frame += dt * .06;
  }
  reset();
  return { pet, reset, follow };
}
