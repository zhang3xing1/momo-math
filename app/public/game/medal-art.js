const ink = '#204b43',
  teal = '#47c4a4',
  mint = '#adedd4',
  sky = '#79c5ee',
  paper = '#fff9e8',
  honey = '#ffcb58',
  coral = '#ff8a61',
  cream = '#ffebac',
  deep = '#176c62',
  white = '#fffefa',
  none = 'none';
const seq = (n, cb) => Array.from({ length: n }, (_, i) => cb(i)).join('');
const path = (d, f = none, s = ink, w = 3) => `<path d="${d}" fill="${f}" stroke="${s}" stroke-width="${w}"/>`;
const box = (x, y, w, h, f = paper, r = 4, s = ink, sw = 2.8) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" stroke="${s}" stroke-width="${sw}"/>`;
const dot = (x, y, r, f = honey, s = ink, w = 3) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="${s}" stroke-width="${w}"/>`;
const oval = (x, y, rx, ry, f, s = ink, w = 3) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" stroke="${s}" stroke-width="${w}"/>`;
const label = (x, y, t, size = 16) =>
  `<text x="${x}" y="${y}" text-anchor="middle" font-family="ui-rounded,system-ui,sans-serif" font-size="${size}" font-weight="750" fill="${ink}">${t}</text>`;
const g = (trans, a) => `<g transform="${trans}">${a}</g>`;
const dash = (d, c = ink, w = 2) => `<g stroke-dasharray="4 4">${path(d, none, c, w)}</g>`;
const axes = (x, y) => path(`M12 ${y}H149l-6 -4m6 4l-6 4M${x} 147V12l-4 6m4 -6l4 6`, none, ink, 2.6);
const tile = (x, y, w, t, f) => box(x, y, w, 31, f, 6) + label(x + w / 2, y + 22, t, 18);
const scale = (y) =>
  path(`M66 ${y + 17}l14 -22 14 22Z`, honey) + path(`M15 ${y}H145`, none, ink, 5) + dot(80, y, 4, coral);
const weights = (x, y, n) => seq(n, (i) => box(x + i * 7, y - 15, 7, 13, honey, 1, ink, 1.7));

const rims = {
  '6a': '#ef9961',
  '6b': '#4aa68a',
  '7a': '#66a7cf',
  '7b': '#b58aca',
  '8a': '#e29947',
  '8b': '#479994',
};

// label() keeps key markings at both sizes. Pass detail() for fine print only.
export function frame(term, draw, small) {
  const pin = draw(small ? () => '' : label);
  const rim = rims[term];
  const shape = 'M44 5H156L195 44V156L156 195H44L5 156V44Z';
  return (
    g('translate(0 5)', path(shape, '#a76028', ink, 3)) +
    path(shape, honey, ink, 3) +
    path('M6 61V44L44 6H156L180 30', none, '#fff4bd', 4) +
    g('translate(10 10) scale(.9)', path(shape, rim, ink, 2.6)) +
    g('translate(17 17) scale(.83)', path(shape, paper, ink, 2.8)) +
    seq(4, (i) =>
      g(
        `rotate(${90 * i} 100 100)`,
        path('M25 19l3.5 6 6 3.5 -6 3.5 -3.5 6 -3.5 -6 -6 -3.5 6 -3.5Z', cream, ink, 1.6),
      ),
    ) +
    g('translate(20 20)', pin)
  );
}

// 6a:1 相反数跷跷板
export function seesaw(detail) {
  return (
    path('M64 119L80 86L96 119Z', honey) +
    path('M9 87H151', none, ink, 6) +
    seq(7, (i) => path(`M${20 + i * 20} 88v7`, none, deep, 2.5)) +
    dot(20, 70, 14, sky) +
    dot(140, 70, 14, coral) +
    detail(20, 48, '−3') +
    detail(140, 48, '3') +
    detail(80, 137, '0') +
    dot(80, 87, 5, paper) +
    path('M39 70H121', none, ink, 2) +
    path('M46 66l-7 4 7 4M114 66l7 4 -7 4')
  );
}

// 6a:2 第 n 串珠链
export function beads() {
  return seq(3, (r) => {
    const n = 5 + r * 3,
      x0 = 80 - (n - 1) * 6,
      y = 42 + r * 38;
    return (
      path(`M${x0 - 12} ${y}h${(n - 1) * 12 + 24}`, none, ink, 3) +
      seq(n, (i) => dot(x0 + 12 * i, y, 5.7, i < 2 ? honey : teal, ink, 1.6)) +
      seq(r + 1, (k) => path(`M${x0 + 18 + k * 36} ${y - 10}v20`, none, ink, 2))
    );
  });
}

// 6a:3 等式天平
export function balance(detail) {
  return (
    scale(102) +
    box(12, 70, 29, 29, teal, 5) +
    label(26, 92, 'x', 20) +
    seq(2, (i) => dot(48 + 12 * i, 93, 6, honey, ink, 1.5)) +
    seq(5, (i) => dot(95 + 12 * i, 93, 6, honey, ink, 1.5)) +
    box(40, 84, 28, 18, none, 8, '#b74429', 2.6) +
    box(123, 84, 28, 18, none, 8, '#b74429', 2.6) +
    path('M54 78V62l-5 5m5 -5l5 5M137 78V62l-5 5m5 -5l5 5', none, '#b74429', 3) +
    detail(80, 43, 'x ＋ 2 ＝ 5', 18)
  );
}

// 6a:4 角平分折扇
export function angleFan(detail) {
  return (
    path('M80 124L12.5 43.6A105 105 0 0 1 80 19Z', mint) +
    path('M80 124L80 19A105 105 0 0 1 147.5 43.6Z', honey) +
    seq(9, (i) => g(`rotate(${i * 10 - 40} 80 124)`, path(`M80 19v${i % 4 ? 6 : 11}`, none, ink, 1.8))) +
    path('M55.57 94.89A38 38 0 0 1 104.43 94.89', none, ink, 2) +
    path('M80 124V19', none, ink, 3.5) +
    detail(56, 65, '40°', 14) +
    detail(104, 65, '40°', 14) +
    dot(80, 124, 7, coral)
  );
}

// 6b:5 等比调色瓶
export function paintBottles(detail) {
  return [0, 1]
    .map((i) => {
      const x = 26 + 62 * i,
        y = 127 - (i + 1) * 39;
      return (
        box(x, y - 19, 45, 146 - y, white, 6) +
        box(x + 1.7, y, 41.6, (i + 1) * 26, sky, 0, none) +
        box(x + 1.7, y + (i + 1) * 26, 41.6, (i + 1) * 13, honey, 2, none) +
        box(x + 8, y - 30, 29, 12, teal, 3) +
        seq((i + 1) * 3 - 1, (j) => path(`M${x + 34} ${y + 13 * (j + 1)}h10`, none, ink, 1.8)) +
        detail(x + 22.5, y + 18, i ? 4 : 2, 14) +
        detail(x + 22.5, y + (i + 1) * 32.5 + 4, i ? 2 : 1, 13)
      );
    })
    .join('');
}

// 6b:6 四分之一圆钟
export function quarterClock() {
  return (
    dot(80, 80, 65, cream) +
    dot(80, 80, 56, white, ink, 2) +
    path('M80 80V24A56 56 0 0 1 136 80Z', honey, none) +
    seq(12, (i) => g(`rotate(${i * 30} 80 80)`, path('M80 28v6', none, ink, 3))) +
    path('M80 34V80H128', none, ink, 4) +
    path('M80 65h15v15', none, deep, 2.4) +
    dot(80, 80, 5, coral) +
    label(60, 109, '¼', 22)
  );
}

// 6b:7 抛币记录章
export function coinToss(detail) {
  return (
    dot(44, 73, 26, honey) +
    dot(44, 73, 20, cream, '#bd7728', 2) +
    path('M44 57L49 68L61 73L49 78L44 89L39 78L27 73L39 68Z', honey, '#af6822', 1.6) +
    [6, 4]
      .map(
        (n, i) =>
          seq(n, (k) => box(82 + 29 * i, 113 - 13 * k, 23, 12, i ? coral : teal, 2, ink, 1.7)) +
          detail(94 + 29 * i, 117 - 13 * n, n, 16),
      )
      .join('') +
    path('M74 127h69', none, ink, 3)
  );
}

// 6b:8 「三杯满」量杯
export function measuringCups() {
  const a = 42,
    b = 118;
  return (
    dash('M42 32H118M42 128H118', '#8cad99') +
    path('M11 32H73L42 128Z', sky) +
    oval(a, 32, 31, 9, '#bbebfb') +
    path('M22 46L37 94', none, white, 4) +
    path('M87 32V128A31 9 0 0 0 149 128V32Z', white) +
    path('M89 96V128A29 7.5 0 0 0 147 128V96Z', sky, none) +
    oval(b, 96, 29, 7, '#b3e6ff', deep, 1.7) +
    oval(b, 32, 31, 9, mint) +
    path('M136 64h13M136 96h13', none, ink, 3) +
    path('M96 50V115', none, white, 4) +
    path('M60 75h18l-6 -6m6 6l-6 6', none, deep, 3.5) +
    label(117, 123, '⅓', 20)
  );
}

// 6b:9 联立双天平
export function doubleBalance() {
  return [58, 123]
    .map(
      (y, i) =>
        scale(y) +
        box(11, y - 23, 21, 20, sky, 3) +
        dot(44, y - 13, 10, coral) +
        (!i ? '' : dot(65, y - 13, 10, coral)) +
        weights(94, y, 5 + i * 2) +
        label(114, y - 22, 5 + i * 2, 16),
    )
    .join('');
}

// 7a:10 同类项拼牌
export function likeTerms() {
  return (
    tile(13, 29, 45, '2x', teal) +
    tile(66, 29, 28, 'y', honey) +
    tile(102, 29, 40, 'x', teal) +
    path('M35 65V78H54V93M122 65V78H54', none, deep, 3) +
    path('M80 65V70H95V87H112V93', none, '#bc711a', 3) +
    tile(27, 98, 57, '3x', teal) +
    label(93, 120, '+', 16) +
    tile(103, 98, 28, 'y', honey)
  );
}

// 7a:11 完全平方拼盘
export function squareOfSum(detail) {
  return (
    box(23, 23, 76, 76, teal, 1) +
    box(99, 23, 38, 76, honey, 1) +
    box(23, 99, 76, 38, honey, 1) +
    box(99, 99, 38, 38, sky, 1) +
    label(61, 69, 'a²', 22) +
    detail(118, 66, 'ab') +
    detail(61, 123, 'ab') +
    detail(118, 124, 'b²', 16)
  );
}

// 7a:12 平方差拼板
export function differenceOfSquares(detail) {
  return (
    path('M40 5H88V37H120V85H40Z', mint) +
    box(40, 5, 48, 32, honey, 1) +
    dash('M88 5H120V37', deep) +
    path('M125 40q22 26 6 49l-2 -9m2 9l8 -3', none, deep, 3) +
    box(24, 93, 80, 48, mint, 1) +
    box(104, 93, 32, 48, honey, 1) +
    g('rotate(-90 13 117)', detail(13, 121, 'a−b', 13)) +
    detail(80, 156, 'a＋b', 14) +
    detail(104, 26, 'b', 15) +
    detail(28, 51, 'a', 15)
  );
}

// 7a:13 分母密码锁
export function fractionLock(detail) {
  return (
    path('M49 56V43A31 31 0 0 1 111 43V56', none, ink, 14) +
    path('M49 56V43A31 31 0 0 1 111 43V56', none, teal, 7) +
    box(26, 48, 108, 96, honey, 13) +
    box(43, 55, 74, 52, paper, 6) +
    label(80, 74, '3', 17) +
    path('M56 80H104') +
    label(80, 99, 'x − 4', 16) +
    seq(
      3,
      (i) =>
        box(41 + 27 * i, 112, 24, 26, i === 1 ? coral : paper, 4, ink, 2) + detail(53 + 27 * i, 131, 3 + i, 15),
    ) +
    path('M67 110L94 139', none, '#ad3333', 3)
  );
}

// 7a:14 旋转风车
export function pinwheel() {
  return (
    seq(4, (i) =>
      g(
        `rotate(${90 * i} 80 80)`,
        path('M80 80L70 13L106 36L111 58Z', [teal, sky, honey, coral][i]) + dot(70, 13, 4, white, ink, 2),
      ),
    ) + dot(80, 80, 9, cream)
  );
}

// 7b:15 解集滑尺
export function interval(detail) {
  return (
    box(13, 38, 134, 31, white, 6) +
    box(13, 73, 134, 31, white, 6) +
    path('M50 53H139M132 48l7 5 -7 5', none, deep, 5) +
    dot(50, 53, 6, white, deep) +
    path('M110 88H21M28 83l-7 5 7 5', none, '#bf5a24', 5) +
    dot(110, 88, 6, coral) +
    dash('M50 63V124M110 97V124', ink, 1.5) +
    path('M50 122H110', none, teal, 8) +
    dot(50, 122, 6, white) +
    dot(110, 122, 6, ink) +
    detail(50, 144, '−1') +
    detail(110, 144, '2')
  );
}

// 7b:16 内错角双轨尺
export function parallelRulers() {
  return (
    box(15, 34, 130, 15, mint, 3) +
    box(15, 111, 130, 15, mint, 3) +
    path('M115 49H84A31 31 0 0 0 91.79 69.55Z', honey, ink, 2) +
    path('M45 111H76A31 31 0 0 0 68.21 90.45Z', honey, ink, 2) +
    path('M140 26.86L20 133.14', none, ink, 5) +
    path('M22 49H115L45 111H138', none, deep, 3)
  );
}

// 7b:17 内角拼扇
export function angleSum(detail) {
  return (
    path('M21 80L66 16L139 80Z', paper) +
    path('M21 80H50A29 29 0 0 0 37.68 56.27Z', teal, ink, 2) +
    path('M66 16L49.32 39.73A29 29 0 0 0 87.81 35.12Z', honey, ink, 2) +
    path('M139 80H110A29 29 0 0 1 117.19 60.88Z', coral, ink, 2) +
    path('M80 140H27A53 53 0 0 1 49.51 96.64Z', teal) +
    path('M80 140L49.51 96.64A53 53 0 0 1 119.85 105.06Z', honey) +
    path('M80 140L119.85 105.06A53 53 0 0 1 133 140Z', coral) +
    detail(80, 112, '180°', 13)
  );
}

// 7b:18 三线合一折纸
export function foldedTriangle() {
  return (
    path('M80 15L15 133H145Z', mint) +
    path('M80 15V133H145Z', honey, none) +
    path('M80 15L145 133H15Z') +
    path('M80 15V133', none, ink, 3.5) +
    path(
      'M80 119h14v14M40 70l16 9M120 70l-16 9M44 127v12M50 127v12M110 127v12M116 127v12M64.56 43.03A32 32 0 0 0 95.44 43.03',
      none,
      ink,
      2.5,
    )
  );
}

// 8a:19 √2 圆规
export function compass(detail) {
  return (
    box(19, 58, 68, 68, mint, 0) +
    path('M19 126L87 58', none, deep, 4) +
    path('M87 58A96.17 96.17 0 0 1 115.167 126', none, '#be681c', 3) +
    path('M10 126H152l-7 -4m7 4l-7 4') +
    dot(19, 126, 4, ink) +
    dot(115.167, 126, 6, honey) +
    detail(53, 46, '1') +
    detail(8, 97, '1') +
    detail(19, 145, '0') +
    label(116, 149, '√2', 17)
  );
}

// 8a:20 根号拼砖
export function radicalTiles(detail) {
  return (
    seq(
      9,
      (i) =>
        box(26 + 36 * (i % 3), 35 + 36 * Math.floor(i / 3), 36, 36, i % 2 ? teal : mint, 2, ink, 2) +
        detail(44 + 36 * (i % 3), 59 + 36 * Math.floor(i / 3), '2', 15),
    ) + seq(3, (i) => detail(44 + 36 * i, 25, '√2', 14))
  );
}

// 8a:21 双根路标
export function signpost(detail) {
  return (
    box(73, 30, 14, 112, '#d89b58', 3) +
    box(8, 30, 144, 36, cream, 6) +
    detail(80, 53, '(x−3)(x＋2)＝0', 14) +
    path('M80 76H28L9 90L28 104H80Z', mint) +
    path('M80 108H132L151 122L132 136H80Z', honey) +
    label(47, 96, 'x＝3', 16) +
    label(112, 128, 'x＝−2', 15)
  );
}

// 8a:22 勾股方格章
export function pythagoras() {
  const grid = (n, f) =>
    box(0, 0, n * 12, n * 12, f, 0, ink, 2.6) +
    seq(n - 1, (i) => path(`M0 ${(i + 1) * 12}h${n * 12}M${(i + 1) * 12} 0v${n * 12}`, none, ink, 1.5));
  return (
    g('translate(20 52)', grid(3, sky)) +
    g('translate(56 88)', grid(4, teal)) +
    g('translate(56 52) rotate(36.8699) translate(0 -60)', grid(5, honey)) +
    path('M56 52V88H104Z', paper) +
    path('M56 78h10v10', none, ink, 2)
  );
}

// 8b:23 菱形骨架
export function rhombus() {
  return (
    path('M80 10L125 80L80 150L35 80Z', mint) +
    path('M80 10L125 80H80ZM80 150L35 80H80Z', teal, none) +
    path('M80 10L125 80L80 150L35 80ZM80 10V150M35 80H125') +
    path('M80 67h13v13M75 47h10M75 113h10M55 75v10M60 75v10M100 75v10M105 75v10', none, ink, 2.8) +
    dot(80, 80, 5, honey)
  );
}

// 8b:24 坐标寻宝盘
export function treasure(detail) {
  return (
    seq(7, (i) => path(`M${19 + i * 20} 20V140M19 ${20 + i * 20}H139`, none, '#c8dfd2', 1.3)) +
    axes(59, 100) +
    path('M59 100H119V60', none, deep, 5) +
    dash('M59 60H119', deep) +
    path('M109 60L115 52H124L130 60L119 72Z', honey) +
    detail(119, 119, '3') +
    detail(43, 66, '2') +
    detail(47, 116, '0')
  );
}

// 8b:25 直线登山扣
export function climbingRoute(detail) {
  return (
    axes(46, 126) +
    path('M46 108H64V72H82V36', none, '#c57221', 4) +
    path('M32 136L93 14', none, deep, 4) +
    seq(3, (i) => dot(46 + 18 * i, 108 - 36 * i, 5.3, honey)) +
    detail(30, 113, '1') +
    detail(30, 77, '3') +
    detail(30, 41, '5') +
    detail(105, 61, '＋2', 14) +
    detail(84, 89, '＋1', 13)
  );
}

// 8b:26 等积双曲线框
export function hyperbola(detail) {
  const f = (x) => ` ${36 + 21 * x} ${122 - (21 * 6) / x}`;
  return (
    box(36, 59, 42, 63, mint, 0, deep, 2.5) +
    path('M36 122V80H99V122Z', '#f9c25299', '#b9641b', 3) +
    axes(36, 122) +
    path('M' + f(1.15) + seq(80, (i) => 'L' + f(1.2 + i * 0.05)), none, ink, 3) +
    dot(78, 59, 5.5, teal) +
    dot(99, 80, 5.5, honey) +
    detail(78, 141, 2) +
    detail(99, 141, 3) +
    detail(22, 64, 3) +
    detail(22, 85, 2)
  );
}
