import { questionImage, solutionPanel, topicList } from './dungeon-ui.js';
import { landscape, points } from './game/dungeon-island.js';
import { esc } from './flow-common.js';

const names = ['例题', '跟练', '关底挑战'];
const num = value => String(value).padStart(2, '0');
const exercises = stage => stage.tasks.slice(1);
const learned = stage => exercises(stage).filter(task => task.status === 'learned').length;
const done = stage => learned(stage) === 2;
const retry = stage => exercises(stage).some(task => task.status === 'retry');
const button = (text, action, id = '', style = '') =>
  `<button type="button" data-dungeon="${action}" data-question="${esc(id)}" class="${style}">${text}</button>`;

// A completed assignment must not permanently displace the child's unfinished topic.
export function recommendedStage({ stages, assigned, lastId }) {
  const pending = stages.filter(stage => !done(stage));
  return pending.find(stage => stage.number === assigned)
    ?? pending.find(stage => exercises(stage).some(task => task.id === lastId))
    ?? pending[0] ?? stages[0];
}

export function nextTask(stage, lastId) {
  const tasks = exercises(stage);
  return tasks.find(task => task.id === lastId && task.status === 'new')
    ?? tasks.find(task => task.status === 'new')
    ?? tasks.find(task => task.status === 'retry') ?? tasks[0];
}

function sidebar(dungeon, stage) {
  const { stages, assigned, lastId } = dungeon;
  const next = nextTask(stage, lastId);
  const label = done(stage) ? '复习本关' : next.status === 'retry' ? '再试一次' :
    next.opened ? '继续练习' : next === stage.tasks[1] ? '开始跟练' : '开始挑战';
  const pending = stages.find(s => s.number === assigned && !done(s));
  const waiting = stages.flatMap(exercises).filter(t => t.status === 'retry').length;
  const segments = stages.map(s => `<i class="${done(s) ? 'ld-lit' : retry(s) ? 'ld-waiting' : ''}"></i>`).join('');
  const rows = stage.tasks.map((task, index) => {
    const state = !index ? '看讲解' : task.status === 'learned' ? '✓ 已学会' :
      task.status === 'retry' ? '⚑ 先留着' : task.opened ? '继续练习' : '未开始';
    return button(`<span>${names[index]}</span><span>${state}　›</span>`, index ? 'open' : 'example', task.id, 'ld-task');
  });
  return `<h2>闯关进度</h2><div class="ld-line"><span>已点亮　<b>${stages.filter(done).length} / ${stages.length}</b> 关</span>
    ${button(`⚑　${waiting} 题待练`, 'retry', '', 'ld-flags')}</div>
    <div class="ld-meter" aria-hidden="true">${segments}</div>
    ${pending && pending !== stage ? `<button class="ld-assigned" data-stage="${pending.number}">本次练习 · ${esc(pending.title)}　›</button>` : ''}
    <section class="ld-card"><small>第 ${num(stage.number)} 关 · ${learned(stage)}/2 已学会</small>
      ${pending === stage ? '<b class="ld-tag">本次练习</b>' : ''}
      <h2>${esc(stage.title)}</h2><p>${esc(stage.aim)}</p>
      ${button(label + ' →', 'open', next.id, 'ld-start')}
      <div class="ld-tasks">${rows.join('')}</div>
    </section>`;
}

function place(node, x, y) {
  node.style.left = `${x / 7.6}%`;
  node.style.top = `${y / 6.2}%`;
}

function renderBoard(root, dungeon, stage) {
  root.innerHTML = `${topicList(dungeon, stage.number)}
    <div class="ld-game"><div class="ld-land">
      ${landscape()}<img class="ld-pet" src="/game/pet-collie.png" alt="">
      <span class="ld-stamp">第 ${num(stage.number)} 关　·　${esc(stage.title)}</span>
    </div><aside class="ld-aside">${sidebar(dungeon, stage)}</aside></div>`;
  const land = root.querySelector('.ld-land');
  const pet = land.querySelector('.ld-pet');
  dungeon.stages.forEach((level, index) => {
    const pin = document.createElement('button');
    const [x, y] = points[index];
    pin.className = done(level) ? 'ld-pin ld-lit' : 'ld-pin';
    pin.dataset.stage = level.number;
    pin.textContent = level.number;
    pin.setAttribute('aria-pressed', String(stage === level));
    const state = done(level) ? '已点亮' : retry(level) ? '待练' : '';
    pin.setAttribute('aria-label', `第${level.number}关 ${level.title} ${state}`.trim());
    if (state) {
      const symbol = document.createElement('sup');
      symbol.textContent = done(level) ? '✓' : '⚑';
      pin.append(symbol);
    }
    if (level === stage) place(pet, x - 60, y + 1);
    place(pin, x, y);
    land.append(pin);
  });
}

function sheet(stage, index, question) {
  const controls = index === 0 ? solutionPanel(question) +
    button('开始跟练 →', 'open', stage.tasks[1].id, 'ld-primary') :
    `<div class="ld-line ld-tools">${button('给我提示', 'hint', question.id)}
      ${button('回看例题', 'example', question.id)}
      ${button('写好了，核对答案', 'answer', question.id, 'ld-primary')}</div>
      <div class="ld-assist" aria-live="polite"></div>`;
  return `<section class="ld-sheet"><div class="ld-line">${button('← 返回副本', 'return')}
      <small>一元一次方程　/　第 ${num(stage.number)} 关</small></div>
    <h1>${esc(stage.title)} · ${names[index]}</h1>
    <p>${index === 0 ? '先试着自己想一想，再看讲解。' : '请在纸上写下步骤。'}点题图可以放大。</p>
    ${questionImage(question)}<div class="ld-response">${controls}</div></section>`;
}

function result(dungeon, stage, index, action) {
  const other = stage.tasks[3 - index];
  const completed = dungeon.stages.filter(done).length;
  const next = dungeon.stages.find(s => s.number > stage.number && !done(s))
    ?? dungeon.stages.find(s => s !== stage && !done(s));
  const title = done(stage) ? `★ 第 ${num(stage.number)} 关已点亮` :
    action === 'leave' ? '⚑ 已放到「再次探索」' : '这道题已学会';
  const onward = other.status === 'new' ? button('继续做' + names[3 - index], 'open', other.id, 'ld-primary') :
    next ? `<button data-stage="${next.number}" class="ld-primary">下一关 · ${esc(next.title)} →</button>` :
      button('看看我的成长', 'growth', '', 'ld-primary');
  return `<section class="ld-sheet ld-result"><small>一元一次方程 · ${esc(stage.title)}</small><h1>${title}</h1>
    <p>${completed === dungeon.stages.length ? '恭喜你，全部专题都已点亮！' : `你已经点亮了 ${completed} 关。`}</p>
    <div class="ld-line">${button('返回副本', 'return')}${button('再次探索', 'retry')}${onward}</div></section>`;
}

export function mountDungeon(root, { dungeon, go, act, questionId }) {
  let stage = recommendedStage(dungeon);
  const scrollTop = () => {
    window.scrollTo(0, 0);
    root.tabIndex = -1;
    root.focus({ preventScroll: true });
  };
  function board(selected, source) {
    const fromMap = source?.matches('.ld-pin');
    stage = selected;
    renderBoard(root, dungeon, stage);
    if (!source || !source.closest('.ld-game, [data-topic]')) scrollTop();
    const focus = root.querySelector(fromMap ? '.ld-pin[aria-pressed=true]' : `[data-topic="${stage.number}"]`);
    focus?.focus({ preventScroll: true });
    if (source && window.innerWidth < 790) root.querySelector('.ld-start').scrollIntoView({ block: 'nearest' });
  }

  async function run(action, id) {
    const response = await act(action, id);
    if (!response || !root.isConnected) return;
    dungeon = response.dungeon;
    stage = dungeon.stages.find(s => s.tasks.some(t => t.id === id));
    const index = stage.tasks.findIndex(task => task.id === id);
    const { question, hint } = response;
    if (action === 'open' || index === 0) {
      root.innerHTML = sheet(stage, index, question);
      scrollTop();
    } else if (action === 'hint' || action === 'example') {
      const assist = root.querySelector('.ld-assist');
      assist.innerHTML = action === 'hint' ? `<p>${esc(hint)}</p>` :
        `<h2>例题 · ${esc(stage.title)}</h2>${questionImage(question)}${solutionPanel(question)}`;
      assist.scrollIntoView({ block: 'nearest' });
    } else if (action === 'answer') {
      const target = root.querySelector('.ld-response');
      const check = index === 2 && stage.challengeCheck || stage.check;
      target.innerHTML = `${solutionPanel(question)}<p>${esc(check)}</p>
        <div class="ld-line">${button('⚑ 先留着', 'leave', id)}${button('我学会了 ✓', 'learn', id, 'ld-primary')}</div>`;
      target.scrollIntoView({ block: 'nearest' });
    } else {
      root.innerHTML = result(dungeon, stage, index, action);
      scrollTop();
    }
  }

  root.onclick = event => {
    const node = event.target.closest('button');
    if (!node) return;
    const { stage: number, topic, dungeon: action, question } = node.dataset;
    if (number || topic) return board(dungeon.stages.find(s => s.number === Number(number || topic)), node);
    if (action === 'return') return board(stage);
    if (action === 'retry' || action === 'growth') return go(action);
    if (action) run(action, question);
  };
  board(stage);
  if (questionId) run('open', questionId);
}
