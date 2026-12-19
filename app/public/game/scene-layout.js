// Use the order of the teaching route to fill the clearings. Neither the
// positions nor a player's location are used as identifiers for progress.
const clearings = [
  [20, 24, 12], [54, 16, 14], [30, 58, 16.5], [88, 36, 22],
  [64, 88, 20.5], [126, 62, 24], [108, 122, 24],
];
export const spawn = { gx: 22, gz: 38 };
export const waters = [
  { gx: 42, gz: 40, rx: 7, rz: 4.5 },
  { gx: 78, gz: 70, rx: 6, rz: 5 },
  { gx: 115, gz: 95, rx: 8, rz: 5.5 },
];

export function inWater(gx, gz, margin = 0) {
  return waters.some(w => ((gx - w.gx) / (w.rx + margin)) ** 2 + ((gz - w.gz) / (w.rz + margin)) ** 2 < 1);
}

export function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

// Only query the part of the world the fixed camera can see. Tile membership
// never changes as a player walks around or picks a different chapter.
export function indexPoints(points) {
  const tile = v => Math.floor(v / 16);
  const cells = new Map();
  for (const point of points) {
    const key = `${tile(point.gx)},${tile(point.gz)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(point);
  }
  return (left, top, right, bottom) => {
    const nearby = [];
    for (let x = tile(left); x <= tile(right); x++) {
      for (let z = tile(top); z <= tile(bottom); z++) {
        const cell = cells.get(`${x},${z}`);
        if (!cell) continue;
        for (const p of cell) {
          if (p.gx >= left && p.gx <= right && p.gz >= top && p.gz <= bottom) nearby.push(p);
        }
      }
    }
    return nearby;
  };
}

export function layoutWorld(chapters, methods) {
  // Keep the teaching clearings in place. Give every other chapter its own
  // patch sized by area, including very large chapters such as quadrilaterals.
  let x = 158, z = 8, rowHeight = 0;
  const regions = chapters.map(({ key, methodCount }, i) => {
    if (clearings[i]) {
      const [cx, cz, radius] = clearings[i];
      return { key, cx, cz, radius: Math.max(radius, Math.sqrt(methodCount) * 3.1) };
    }
    const radius = Math.ceil(3.8 * Math.sqrt(methodCount));
    if (x + 2 * radius > 365) {
      z += rowHeight + 7;
      rowHeight = 0;
      x = z < 158 ? 158 : 8;
    }
    const region = { key, cx: x + radius, cz: z + radius, radius, spiral: true };
    rowHeight = Math.max(rowHeight, 2 * radius);
    x += 2 * radius + 7;
    return region;
  });
  const size = Math.max(160, ...regions.map(r => Math.ceil(Math.max(r.cx, r.cz) + r.radius + 8)));
  const levels = [];
  function place(method, i, region, count) {
    const seed = method.methodId || method.id;
    if (region.spiral) {
      // Golden-angle spacing stays above five units even with small jitter.
      const r = 3.8 * Math.sqrt(i + 1);
      const angle = i * 2.399963229728653 + hash01(region.key) * Math.PI * 2;
      const gx = region.cx + r * Math.cos(angle) + (hash01(seed + 'x') - .5) * .5;
      const gz = region.cz + r * Math.sin(angle) + (hash01(seed + 'z') - .5) * .5;
      return { ...method, gx, gz };
    }
    for (let attempt = 0; attempt < 400; attempt++) {
      const t = i + hash01(seed + ':' + attempt) * 0.7 + attempt * 0.37;
      const ring = attempt < 48 ? 0.42 + 0.58 * Math.sqrt((i + 0.35) / count) : Math.sqrt(hash01(seed + 'ring' + attempt));
      const r = (region.radius + Math.max(0, attempt - 90) * 0.15) * ring * (0.9 + hash01(seed + 'r' + attempt) * 0.22);
      const angle = t * 2.399963229728653 + hash01(seed + 'a' + attempt) * 1.2;
      const gx = region.cx + Math.cos(angle) * r + (hash01(seed + 'x' + attempt) - 0.5) * 1.4;
      const gz = region.cz + Math.sin(angle) * r * 0.95 + (hash01(seed + 'y' + attempt) - 0.5) * 1.4;
      if (gx < 5 || gz < 5 || gx > size - 5 || gz > size - 5 || inWater(gx, gz, 2.5)) continue;
      if (Math.abs(gx - spawn.gx) < 6.5 && gz > spawn.gz - 4 && gz < spawn.gz + 12) continue;
      if (Math.hypot(gx - region.cx, gz - region.cz) < 2.4) continue;
      if (levels.some(p => (gx - p.gx) ** 2 + (gz - p.gz) ** 2 < 5.2 ** 2)) continue;
      return { ...method, gx, gz };
    }
    throw new Error('当前地图没有足够的空间放置宝箱。');
  }
  for (const region of regions) {
    const list = methods.filter(method => method.chapterKey === region.key);
    list.forEach((method, index) => levels.push(place(method, index, region, list.length)));
  }
  if (levels.length !== methods.length) throw new Error('地图章节与方法不一致。');
  return { levels, regions, size };
}

export function standSpot(level, levels) {
  const positions = [[2.7, 1.5], [-2.7, 1.5], [2.9, 0.4], [-2.9, 0.4], [2.4, 2.4], [-2.4, 2.4]];
  let best, score = -1;
  for (const [dx, dz] of positions) {
    const gx = level.gx + dx, gz = level.gz + dz;
    if (inWater(gx, gz)) continue;
    let gap = 6;
    for (const other of levels) {
      if (other !== level) gap = Math.min(gap, Math.hypot(other.gx - gx, other.gz - gz));
    }
    if (gap > score) { score = gap; best = { gx, gz }; }
  }
  return best;
}
