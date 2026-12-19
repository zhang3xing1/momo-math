import assert from 'node:assert/strict';
import test from 'node:test';
import { getChapterMedal, medalIcon } from '../public/game/medals.js';

// Term, chapter, keepsake, markings in the detail and in the collection.
const chapters = [
  ['6a', 1, '相反数跷跷板', '−3 3 0', ''],
  ['6a', 2, '第 n 串珠链', '', ''],
  ['6a', 3, '等式天平', 'x x ＋ 2 ＝ 5', 'x'],
  ['6a', 4, '角平分折扇', '40° 40°', ''],
  ['6b', 5, '等比调色瓶', '2 1 4 2', ''],
  ['6b', 6, '四分之一圆钟', '¼', '¼'],
  ['6b', 7, '抛币记录章', '6 4', ''],
  ['6b', 8, '「三杯满」量杯', '⅓', '⅓'],
  ['6b', 9, '联立双天平', '5 7', '5 7'],
  ['7a', 10, '同类项拼牌', '2x y x 3x + y', '2x y x 3x + y'],
  ['7a', 11, '完全平方拼盘', 'a² ab ab b²', 'a²'],
  ['7a', 12, '平方差拼板', 'a−b a＋b b a', ''],
  ['7a', 13, '分母密码锁', '3 x − 4 3 4 5', '3 x − 4'],
  ['7a', 14, '旋转风车', '', ''],
  ['7b', 15, '解集滑尺', '−1 2', ''],
  ['7b', 16, '内错角双轨尺', '', ''],
  ['7b', 17, '内角拼扇', '180°', ''],
  ['7b', 18, '三线合一折纸', '', ''],
  ['8a', 19, '√2 圆规', '1 1 0 √2', '√2'],
  ['8a', 20, '根号拼砖', '2 2 2 2 2 2 2 2 2 √2 √2 √2', ''],
  ['8a', 21, '双根路标', '(x−3)(x＋2)＝0 x＝3 x＝−2', 'x＝3 x＝−2'],
  ['8a', 22, '勾股方格章', '', ''],
  ['8b', 23, '菱形骨架', '', ''],
  ['8b', 24, '坐标寻宝盘', '3 2 0', ''],
  ['8b', 25, '直线登山扣', '1 3 5 ＋2 ＋1', ''],
  ['8b', 26, '等积双曲线框', '2 3 3 2', ''],
];

test('六册按册别和章号联合查找，跨册、缺失和未知章节不冒领其他图案', () => {
  const terms = new Set(chapters.map(([term]) => term));
  for (const [term, chapter, name] of chapters) {
    const medal = getChapterMedal(term, chapter);
    assert.equal(medal.name, name);
    assert.match(medal.text, /[。！]$/);
    for (const other of terms) {
      if (other === term) continue;
      assert.equal(getChapterMedal(other, chapter), null);
      assert.equal(medalIcon(other, chapter), null);
    }
  }
  for (const args of [[], ['6a'], ['6b', '8'], ['8b', 27], ['9a', 1]]) {
    assert.equal(getChapterMedal(...args), null);
    assert.equal(medalIcon(...args), null);
  }
  assert.deepEqual(getChapterMedal('6b', 8), {
    name: '「三杯满」量杯', text: '底一样大，高也一样。用圆锥杯装满水，倒三次，正好装满圆柱杯！',
  });
});

// Capture the SVG at the DOM boundary without adding a browser dependency to node --test.
function captureSvg(t) {
  const previous = globalThis.document;
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  globalThis.document = {
    createElementNS(namespace, tag) {
      assert.equal(namespace, 'http://www.w3.org/2000/svg');
      assert.equal(tag, 'svg');
      return { attrs: {}, setAttribute(key, value) { this.attrs[key] = value; } };
    },
  };
}

function silhouette(svg) {
  return svg.innerHTML.replace(/<text [^>]+>.*?<\/text>/g, '');
}

test('26 枚缩略图沿用各自轮廓和关键标记，详情显示细小数值，尺寸交给调用方', t => {
  captureSvg(t);
  const shapes = new Set();
  for (const [term, chapter, name, full, mini] of chapters) {
    const small = medalIcon(term, chapter, { small: true });
    const detail = medalIcon(term, chapter);
    assert.equal(small.attrs['aria-hidden'], 'true');
    assert.equal(detail.attrs.role, 'img');
    assert.ok(detail.attrs['aria-label']);
    for (const [svg, labels] of [[small, mini], [detail, full]]) {
      assert.equal(svg.attrs.viewBox, '-3 -2 206 208');
      assert.equal(svg.attrs.width, undefined);
      assert.equal(svg.attrs.height, undefined);
      assert.doesNotMatch(svg.innerHTML, /<button|<script|href=|NaN|undefined/);
      const marks = Array.from(svg.innerHTML.matchAll(/<text [^>]+>(.*?)<\/text>/g), match => match[1]);
      assert.equal(marks.join(' '), labels, name);
    }
    assert.equal(silhouette(small), silhouette(detail), name);
    shapes.add(silhouette(small));
  }
  assert.equal(shapes.size, 26);
});

test('缩略图保留珠链分组、两只等口径量杯、两架天平和九块方砖', t => {
  captureSvg(t);
  const small = (term, chapter) => medalIcon(term, chapter, { small: true }).innerHTML;
  const beads = small('6a', 2);
  assert.deepEqual([42, 80, 118].map(y => beads.split(`cy="${y}"`).length - 1), [5, 8, 11]);
  const cups = small('6b', 8);
  assert.equal(cups.match(/<ellipse [^>]*cy="32" rx="31" ry="9"/g).length, 2);
  const scales = small('6b', 9);
  assert.deepEqual([43, 108].map(y => scales.split(`y="${y}" width="7"`).length - 1), [5, 7]);
  assert.equal(small('8a', 20).match(/<rect [^>]*width="36" height="36"/g).length, 9);
});
