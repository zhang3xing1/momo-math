import { drawGirl } from './girl-pixels.js';
import { medalIcon } from './medals.js';
import { daylight } from './daylight.js';

// A small cutaway of the study. The window follows the local sky, while the
// room stays warm and readable. All coordinates are on a 240 by 116 pixel grid.
function paintRoom(canvas, { night, sky }, waiting) {
  const g = canvas.getContext('2d');
  if (!g) return;
  const oak = '#754535', shade = '#502f30', wood = '#ad653d', edge = '#f0a95d';
  const box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const frame = (x, y, w, h, c, border = shade) => {
    box(x, y, w, h, border); box(x + 1, y + 1, w - 2, h - 2, c);
  };
  box(0, 0, 240, 116, '#f2cd90');
  for (let x = 1; x < 240; x += 12) {
    box(x, 0, 1, 74, '#eac088'); box(x + 1, 0, 1, 74, '#fbdb9d');
  }
  for (const x of [0, 65, 163, 233]) {
    box(x, 0, 7, 74, oak); box(x + 1, 0, 4, 74, wood); box(x + 1, 0, 1, 74, edge);
  }
  box(0, 0, 240, 6, oak); box(0, 1, 240, 3, wood);
  box(0, 68, 240, 48, shade); box(0, 69, 240, 5, wood);
  for (let y = 75; y < 116; y += 8) {
    box(0, y, 240, 8, oak);
    for (let x = (y % 3) * -19; x < 240; x += 55) {
      box(x, y, 54, 7, y % 3 ? '#c5784b' : '#ce8352'); box(x, y, 54, 1, '#ed9b5c');
      box(x + 8, y + 3, 14, 1, '#b66b47'); box(x + 4, y + 4, 6, 1, '#d98b4f');
    }
  }
  // A pair of curtains, distant pines and the four lights of the window.
  frame(79, 9, 77, 48, oak);
  box(82, 12, 71, 42, sky);
  const orb = night ? '#fff7cb' : '#fff8b4';
  box(128, 17, 7, 11, orb); box(126, 19, 11, 7, orb); box(127, 18, 9, 9, orb);
  if (night) {
    box(131, 16, 6, 9, sky); box(130, 18, 2, 5, sky);
    for (const x of [87, 94, 101, 110, 124, 140, 146]) box(x, 15 + x * 3 % 13, 1, 1, orb);
  } else {
    box(87, 25, 20, 3, '#fff4da'); box(93, 22, 9, 3, '#fff4da'); box(134, 29, 13, 2, '#fff4da');
  }
  for (let x = 82; x <= 152; x++) {
    const h = Math.round(15 + 5 * Math.sin(x * .18));
    box(x, 54 - h, 1, h, night ? '#343b65' : '#6c9c91');
    const hill = 6 + Math.round(4 * Math.sin(x * .28));
    box(x, 54 - hill, 1, hill, night ? '#153c49' : '#467969');
  }
  box(115, 11, 4, 44, oak); box(82, 32, 71, 3, oak);
  for (let i = 0; i < 44; i++) {
    const w = 6 + Math.round(Math.abs(29 - i) * .32);
    for (const x of [79, 156 - w]) {
      box(x, 10 + i, w, 1, '#296258'); box(x + 2, 10 + i, w - 4, 1, '#509778');
      if (i > 26 && i < 30) box(x, 10 + i, w, 1, '#ffcd68');
    }
  }
  frame(76, 54, 83, 5, wood); box(77, 55, 81, 1, edge);
  // Pinboard and a hand-drawn map above the desk.
  frame(14, 13, 42, 25, '#bf7844', oak); frame(18, 16, 24, 18, '#fff2bf', '#d28d4b');
  for (let i = 0; i < 3; i++) {
    box(21 + i * 5, 26 - i * 3, 7, 3, '#8eb169'); box(22 + i * 5, 25 - i * 3, 4, 1, '#8eb169');
  }
  box(44, 17, 9, 16, '#fff6ce'); box(29, 16, 2, 2, '#ce5337');
  box(45, 16, 7, 2, '#9e5534');
  for (const y of [25, 28, 31]) box(46, y, 5, 1, '#c69e71');
  if (waiting) {
    box(46, 19, 1, 5, '#84432c'); box(47, 19, 5, 3, '#ef691c'); box(51, 20, 1, 1, '#fff6ce');
  }
  frame(8, 61, 57, 21, wood); box(27, 66, 18, 16, '#733f35');
  for (const x of [10, 46]) for (const y of [66, 73]) {
    frame(x, y, 17, 7, '#c47c44', oak); box(x + 7, y + 2, 3, 2, '#ffd275');
  }
  frame(6, 59, 62, 6, wood); box(7, 60, 60, 2, edge);
  frame(13, 48, 3, 11, '#559585'); frame(9, 57, 11, 2, oak);
  frame(9, 44, 11, 4, '#48826e'); frame(7, 47, 15, 5, '#58977b'); box(9, 51, 11, 2, '#fff9b1');
  frame(26, 55, 20, 5, '#ffefb9'); box(35, 56, 1, 3, '#c39e77');
  for (const x of [49, 52, 56]) box(x, 46 + x % 3, 2, 11, x % 2 ? '#d05f4a' : '#4f837b');
  frame(48, 52, 11, 8, '#b55440');
  // Actual earned medals are mounted over the top shelf by the DOM layer.
  frame(175, 17, 56, 65, wood); frame(179, 21, 48, 54, oak);
  for (const y of [36, 53, 71]) {
    box(178, y, 50, 3, wood); box(178, y, 50, 1, edge);
    if (y === 36) continue;
    for (let i = 0; i < 9; i++) {
      const x = 181 + i * 5, h = 9 + (i * y * 3) % 6;
      box(x, y - h, 4, h, ['#74b39d','#f4af4f','#ef8062','#92aadd','#f7d29c'][(i + y) % 5]);
      box(x, y - 4, 4, 1, '#fff1c3');
    }
  }
  for (const x of [183, 212]) {
    frame(x, 12, 8, 6, '#ce6b45'); box(x - 1, 12, 10, 2, '#ed8f4e');
    box(x + 3, 6, 2, 6, '#356e4d'); box(x, 8, 4, 3, '#5f964c'); box(x + 4, 6, 4, 3, '#75a044');
  }
  frame(67, 82, 106, 28, '#34847c'); frame(70, 84, 100, 24, '#478e7a', '#ffe098');
  for (let x = 74; x < 167; x += 8) {
    box(x, 86, 4, 1, '#ecbc70'); box(x, 105, 4, 1, '#ecbc70');
  }
  g.translate(68, 21);
  drawGirl(g, 'se');
}

export function cottage({ name, saved, recommended, levels, chapters, visit, resume }) {
  const room = document.createElement('section');
  room.className = 'gm-cottage';
  room.innerHTML = `<h2></h2>
    <div class="gm-room"><canvas width="240" height="116" aria-label="木屋里有书桌、书架和小禾的地毯"></canvas>
      <div class="gm-shelf" aria-hidden="true"></div>
      <span class="gm-touch-desk" aria-hidden="true"></span>
      <span class="gm-touch-notes" aria-hidden="true"></span>
      <span class="gm-touch-shelf" aria-hidden="true"></span>
      <button class="gm-pup" type="button" aria-label="摸摸小边牧"><img alt="" src="/game/pet-collie-front-l.png"></button>
    </div>
    <p role="status">小边牧在等你，摸摸它吧。</p>
    <div class="gm-furniture">
      <button type="button"><strong>书桌</strong><small></small></button>
      <button type="button"><strong>橙旗笔记</strong><small></small></button>
      <button type="button"><strong>勋章柜</strong><small></small></button>
    </div>
    <details><summary>我的伙伴 · 小边牧</summary><img src="/game/pet-collie-ref.png" alt="小边牧的白鼻梁、白胸脯和白尾尖" loading="lazy"></details>`;
  room.querySelector('h2').textContent = name + '的小屋';
  const waiting = levels.reduce((n, level) => n + level.retry, 0);
  paintRoom(room.querySelector('canvas'), daylight(new Date().getHours()), waiting);
  const earned = chapters.filter(ch => ch.earnedAt).sort((a, b) => b.earnedAt.localeCompare(a.earnedAt));
  for (const ch of earned.slice(0, 3)) {
    const medal = medalIcon(ch.term, ch.chapter, { small: true });
    if (medal) room.querySelector('.gm-shelf').append(medal);
  }
  const dog = room.querySelector('.gm-pup');
  let pets = 0;
  dog.onclick = () => {
    room.querySelector('[role=status]').textContent = ['小边牧蹭了蹭你的手。', '小边牧把爪子搭在你手上。'][pets++ % 2];
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dog.getAnimations().forEach(a => a.cancel());
      dog.animate([{ translate: '0 0' }, { translate: '0 -12%' }, { translate: '0 0' }], { duration: 360 });
    }
  };
  const [desk, notes, shelf] = room.querySelectorAll('.gm-furniture button');
  const review = saved?.questions.some(q => q.id === saved.lastId && q.status === 'learned');
  desk.lastChild.textContent = saved ? (review ? '复习 #' : '继续 #') + saved.pos : recommended ? '去推荐关卡' : '看地图';
  notes.lastChild.textContent = waiting ? '再试 ' + waiting + ' 题' : '暂无留题';
  shelf.lastChild.textContent = earned.length + ' / ' + chapters.length + ' 枚';
  desk.onclick = () => saved ? resume(saved.lastId) : visit('map', recommended?.id);
  notes.onclick = () => visit('retry');
  shelf.onclick = () => visit('growth');
  // The labelled controls remain the single keyboard stop for each room object.
  for (const [item, action] of [['desk', desk], ['notes', notes], ['shelf', shelf]]) {
    const object = room.querySelector('.gm-touch-' + item);
    object.title = action.firstChild.textContent + ' · ' + action.lastChild.textContent;
    object.onclick = () => action.click();
  }
  return room;
}
