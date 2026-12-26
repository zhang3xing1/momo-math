export const girlSole = 77, girlHeight = 54;
// One stride at 60 frame units/s. The second foot follows half a cycle later.
export const stride = [0, 4, 6, 4, 0, -4, -6, -4];
// Include foreshortening here so the support foot always stays at zero.
const liftFront = [3, 1, 0, 0, 0, 0, 2, 3];
const liftSide = [3, 1, 0, 0, 0, 0, 0, 2];
const liftBack = [3, 3, 2, 0, 0, 0, 0, 1];

export function drawGirl(g, facing, phase = -1, gesture = 0) {
  const back = facing.startsWith('n');
  const side = facing === 'e' || facing === 'w';
  const diagonal = facing.length === 2;
  const turned = side || diagonal;
  const mirror = facing.endsWith('w');
  const lift = back ? liftBack : side ? liftSide : liftFront;
  const walking = phase >= 0;
  const swing = walking ? stride[phase] : 0;
  const tug = gesture === 'tug';
  const bob = (walking && swing === 0) || tug ? 1 : 0;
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
    if (gesture === 'reach' || tug) {
      const sign = Math.sign(x);
      const elbow = side ? 3 : sign * 10;
      const palm = side ? 2 : sign * 5;
      const y = tug ? 23 : 26;
      limb(x, 21, elbow, y + 3, near ? TOP : TOP_SH);
      limb(palm, y, elbow, y + 5, skin);
      R(palm - 2, y - 1, 4, 3, skin);
      return;
    }
    limb(x, 24, x + reach, hand, skin);
    R(x - 2 + reach, hand - 1, 4, 2, skin);
    R(x - 2, 20, 4, 5, near || !turned ? TOP : TOP_SH);
    R(x - 2, 24, 4, 1, TOP_SH);
  }
  // Ochre canvas knapsack, leather binding and a brass clasp. Keep the far
  // strap behind the chest and the side pocket behind the swinging sleeve.
  const pack = '#ca803f', leather = '#703e2d', flap = '#f4b453';
  function backpack(x, w) {
    const y = tug ? 19 : 21;
    R(x, y, w, 13, leather); R(x + 1, y - 1, w - 2, 15, leather);
    R(x + 1, y, w - 2, 12, pack); R(x + 1, y, w - 2, 4, flap);
    R(x + 1, y + 4, w - 2, 1, leather);
    const center = x + Math.floor(w / 2);
    R(center - 1, y + 3, 2, 4, leather); R(center - 1, y + 5, 2, 1, '#fff3af');
    R(x + 2, y + 8, w - 4, 1, flap);
  }
  if (turned && !back) backpack(side ? -11 : -10, 7);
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
  if (back) backpack(diagonal ? -9 : -7, diagonal ? 12 : 14);
  else {
    R(-5, 20, 2, 10, leather); R(-5, 20, 1, 7, flap);
    if (!turned) { R(3, 20, 2, 10, leather); R(4, 20, 1, 7, flap); }
  }
  arm(true);

  // Bobbed hair, fringe and ribbon. Only the cheek shows on a rear diagonal.
  const glance = gesture === 'glance';
  const profile = glance ? diagonal : side;
  const diagonalView = glance ? !diagonal : diagonal;
  const backView = back && (!glance || !diagonal);
  const lookingAside = profile || diagonalView;
  R(-6, 2, 12, 17, HAIR); R(-8, 5, 16, 12, HAIR);
  R(-7, 3, 14, 4, HAIR); R(-7, 14, lookingAside ? 12 : 14, 6, HAIR);
  R(-5, 4, 10, 2, HAIR_HI); R(-6, 6, 3, 2, HAIR_HI);
  if (backView) {
    if (diagonalView) {
      R(5, 10, 3, 7, SKIN_SH); R(6, 11, 2, 5, SKIN);
      R(4, 16, 2, 3, SKIN_SH); R(-7, 16, 6, 5, HAIR);
    }
    R(-6, 12, 2, 6, HAIR_HI); R(-3, 15, 1, 4, HAIR_HI);
    R(diagonalView ? 0 : 4, 13, 2, 5, HAIR_HI);
  } else {
    const left = profile ? 1 : diagonalView ? -3 : -5;
    const right = lookingAside ? 8 : 5;
    R(left, 9, right - left, 8, SKIN);
    R(left + 1, 17, right - left - 2, 2, SKIN);
    R(left, 9, 1, 2, HAIR); R(left + 3, 9, 2, 1, HAIR);
    R(-7, 12, 2, 6, HAIR_HI);
    if (profile) {
      R(-1, 12, 2, 3, SKIN_SH); R(8, 13, 1, 2, SKIN);
      R(5, 11, 2, 3, EYE); R(3, 14, 2, 1, '#e59279');
    } else {
      const center = diagonalView ? 3 : 0;
      R(center - 4, 11, 2, 3, EYE); R(center + 2, 11, 2, 3, EYE);
      R(center - 5, 14, 2, 1, '#e59279'); R(center + 3, 14, 2, 1, '#e59279');
      R(center - 1, 16, 2, 1, '#c07860');
    }
  }
  const tie = profile ? -5 : diagonalView ? -3 : 0;
  R(tie - 4, 0, 3, 4, TIE); R(tie + 1, 0, 3, 4, TIE);
  R(tie - 1, 1, 2, 2, '#ff96a0');
}
