import assert from 'node:assert/strict';
import test from 'node:test';
import { content } from '../flow-domain.mjs';
import { teachingChapters } from '../public/flow-route.js';
import { gameLevels } from '../public/game/levels.js';
import { growthPanel } from '../public/game/growth.js';
import { renderPlay } from '../public/learn-play.js';

const award = { term: '6b', chapter: 8, earnedAt: '2026-12-01T09:30:00.000Z' };
const method = { term: '6b', chapter: 8, chapterTitle: '圆柱和圆锥', id: 'cups', title: '体积', taught: true };

// Record rendered controls and their handlers without requiring a browser for node --test.
function controls(t) {
  const previous = globalThis.document;
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  function createElement(tag) {
    return {
      tag, children: [], attrs: {},
      append(...nodes) {
        for (const node of nodes) if (typeof node === 'object') node.parentNode = this;
        this.children.push(...nodes);
      },
      prepend(...nodes) { this.children.unshift(...nodes); },
      replaceChildren(...nodes) { this.children = []; this.append(...nodes); },
      setAttribute(name, value) { this.attrs[name] = value; },
      removeAttribute(name) { delete this.attrs[name]; },
      addEventListener(name, fn) { this[`on${name}`] = fn; },
      focus() {}, scrollIntoView() {},
    };
  }
  globalThis.document = { createElement, createElementNS: (_, tag) => createElement(tag) };
  return createElement('main');
}

function tree(node) {
  return typeof node === 'string' ? [] : [node, ...node.children.flatMap(tree)];
}
const button = (root, label) => tree(root).find(node => node.tag === 'button' && node.children.includes(label));

test('勋章收藏沿用 26 章目录顺序，关闭章节仍有详情，跨册同号不混用，旧存档显示轮廓', t => {
  controls(t);
  const route = teachingChapters(content);
  const methods = route.map(({ term, chapter, title }) => ({ term, chapter, chapterTitle: title, id: 'm' + chapter, taught: false }));
  const medals = [{ ...award, term: '8b', chapter: 26 }, { ...award, term: '7a' }, { ...award, term: '7a', chapter: 10 }];
  for (const map of [{ methods, medals }, { methods }]) {
    const { chapters, levels } = gameLevels(map);
    let detail;
    const panel = growthPanel(levels, { chapters, showMedal: (chapter, medal) => { detail = { chapter, medal }; } });
    button(panel, `勋章 ${map.medals ? 2 : 0}/26`).onclick();
    const tiles = tree(panel).filter(node => node.className === 'gm-medal');
    assert.equal(tiles.length, 26);
    assert.deepEqual(tiles.map(tile => tile.children.at(-1)), route.map(row => row.title));
    assert.deepEqual(tiles.flatMap((tile, i) => tile.disabled ? [] : [i]), map.medals ? [2, 25] : []);
    if (map.medals) {
      tiles[2].onclick();
      assert.equal(detail.chapter.key, '7a-10');
      assert.equal(detail.chapter.earnedAt, award.earnedAt);
      assert.equal(detail.medal.name, '同类项拼牌');
    }
    button(panel, '全部已学会').onclick();
    assert.ok(!tree(panel).some(node => node.className === 'gm-medals'));
  }
});

test('题后只有本次同章颁发时展开纪念卡，突破和复习入口保留，历史勋章或旧响应不触发', async t => {
  const host = controls(t);
  const map = status => ({ methods: [{ ...method, questions: [{ id: 'q', status }] }] });
  const question = { id: 'q', prompt: '求体积', steps: [] };
  for (const [previous, result, expected] of [
    ['retry', { map: { ...map('learned'), medals: [award] }, newMedal: award, breakthrough: true }, true],
    ['learned', { map: { ...map('learned'), medals: [award] } }, false],
    ['new', { map: map('learned') }, false],
    ['new', { map: map('learned'), newMedal: { ...award, chapter: 9 } }, false],
  ]) {
    renderPlay(host, { map: map(previous), question, act: async () => result });
    await button(host, previous === 'learned' ? '复习完成' : '我学会了').onclick();
    const cards = tree(host).filter(node => node.tag === 'details');
    assert.equal(cards.length, expected ? 1 : 0);
    if (expected) {
      assert.ok(cards[0].open);
      assert.ok(tree(cards[0]).some(node => node.children.includes('圆柱和圆锥 · 本章当前开放的练习已完成')));
      assert.ok(tree(host).some(node => node.children.includes('我学会的难题')));
    }
    assert.ok(button(host, '我的成长') && button(host, '再练这道题'));
  }
});

test('留题举旗，首次学会点亮星星，只有本次突破从旗变星，复习不再庆祝', async t => {
  const host = controls(t);
  const map = status => ({ methods: [{ ...method, questions: [{ id: 'q', status }] }] });
  const question = { id: 'q', prompt: '求体积', steps: [] };
  for (const [previous, label, breakthrough, flag, star] of [
    ['new', '先留着', false, true, false],
    ['new', '我学会了', false, false, true],
    ['retry', '我学会了', true, true, true],
    ['retry', '我学会了', false, false, true],
    ['learned', '复习完成', false, false, false],
  ]) {
    renderPlay(host, { map: map(previous), question, act: async action => ({
      map: map(action === 'learn' ? 'learned' : 'retry'), breakthrough,
    }) });
    await button(host, label).onclick();
    const bird = tree(host).find(node => node.className === 'lp-bird');
    assert.equal(bird.attrs['aria-hidden'], 'true');
    assert.equal(bird.innerHTML.includes('lp-pennant'), flag);
    assert.equal(bird.innerHTML.includes('lp-star'), star);
    assert.equal(bird.innerHTML.includes('lp-rays'), star);
    assert.ok(button(host, label === '先留着' ? '再次探索' : '我的成长'));
  }
});
