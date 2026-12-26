import { gameLevels, nextLevelId } from './game/levels.js';
import { getChapterMedal, medalIcon } from './game/medals.js';

const paths = {
  back: 'M20 12H4m7-7-7 7 7 7',
  next: 'M4 12h16m-7-7 7 7-7 7',
  hint: 'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9zM10 21h4m-2-5v-5l-2-2m2 2 2-2',
  example: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  solution: 'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 8h8m-8 4h8m-8 4h4',
  leave: 'M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5Z',
  learn: 'm4 12 5 5L20 6',
  retry: 'M4 4v6h6M4 10a8 8 0 1 1 1.4 7',
  star: 'M12 2q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10Z',
};

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function icon(name) {
  const node = element('span', 'lp-icon');
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
  return node;
}

function button(label, onClick, symbol, variant = '') {
  const node = element('button', `lp-button ${variant}`, label);
  node.type = 'button';
  if (symbol) node.prepend(icon(symbol));
  node.addEventListener('click', onClick);
  return node;
}

// The bird holds a pencil during practice and review, and the map's notched
// pennant or a star for a new result. Only a breakthrough shows both in turn.
function handProp(state) {
  if (state === 'play' || state === 'review') {
    return '<path d="m142 128 8-25 38-49q6-5 13 1t3 12l-39 48Z" fill="#ffbd47"/><path d="m142 128 8-25 15 12Z" fill="#ffe8b7"/><path d="m182 62 16 12m-43 32 29-37"/>';
  }
  const flag = `<g class="lp-pennant" transform="translate(173 21) rotate(13) scale(3)">
    <path fill="#a7401c" d="M0 0h18v2h-2v2h-2v3h2v2h2v2H0z"/>
    <path fill="#ff872e" d="M1 1h15v1h-2v2h-2v3h2v2h2v1H1z"/>
    <path fill="#ffdf86" d="M1 1h13v1H1zM2 3h1v2H2zm0 4h1v2H2z"/>
  </g>`;
  const star = `<g class="lp-star">
    <g transform="translate(152 6) scale(3)">
      <path fill="#914820" d="M7 0h4v3h2v3h5v4h-2v2h-2v3h1v3h-4v-2H7v2H3v-3h1v-3H2v-2H0V6h5V3h2z"/>
      <path fill="#ffca43" d="M8 1h2v3h2v3h5v2h-2v2h-2v4h1v2h-2v-2H6v2H4v-2h1v-4H3V9H1V7h5V4h2z"/>
      <path fill="#fff5b4" d="M7 5h2v2h2v2H9v2H7V9H5V7h2z"/>
    </g>
  </g>`;
  return `<path d="M151 124l24-106" stroke-width="6"/><path d="M151 124l24-106" stroke="#c28648" stroke-width="3"/>
    <g stroke="none" shape-rendering="crispEdges">
      ${state === 'learn' ? '' : flag}${state === 'leave' ? '' : star}
    </g>`;
}

function companion(state) {
  const won = state === 'learn' || state === 'breakthrough';
  const bird = element('div', 'lp-bird');
  bird.setAttribute('aria-hidden', 'true');
  bird.innerHTML = `<svg viewBox="0 0 228 164" fill="none" stroke-linejoin="round" stroke-linecap="round">
    <ellipse cx="110" cy="148" rx="66" ry="7" fill="#164d40" opacity=".12"/>
    ${won ? `<g class="lp-rays" fill="#f7ab31" shape-rendering="crispEdges">
      <path d="M36 30h5v8h8v5h-8v8h-5v-8h-8v-5h8zM16 69h6v6h-6zM199 89h4v6h6v4h-6v6h-4v-6h-6v-4h6z"/>
    </g>` : ''}
    <g class="lp-body" stroke="#153f37" stroke-width="3.5">
      <path d="M78 129l-2 14-12 3m50-15 2 12 12 2" stroke-width="6"/>
      <path d="M64 109q-17 6-38-8 0 27 43 27" fill="#27786a"/>
      <path d="M85 46Q69 26 86 27l13 13q3-27 15-20 7 4-3 22" fill="#75bb83"/>
      <path d="M51 87c0-27 19-49 49-49 32 0 50 26 50 59q0 42-53 42-53 0-46-52Z" fill="#247563"/>
      <path d="M69 86c-15-28 16-45 35-26 24-21 49 2 34 28 19 27 0 48-37 48-38 0-54-19-32-50Z" fill="#fff8df" stroke="none"/>
      <path d="m67 88-29-8 5 12-13 11q27 3 42-6" fill="#ec7032"/>
      <path d="M56 83q37 20 86 6l4 10q-46 17-94-5Z" fill="#ff9643"/>
      <g class="lp-eyes" fill="#153f37">
        ${won ? '<path d="M80 75q5-11 11 0m23 0q5-11 11 0" stroke-width="4" fill="none"/>' : '<ellipse cx="86" cy="73" rx="2.7" ry="4"/><ellipse cx="119" cy="73" rx="2.7" ry="4"/>'}
      </g>
      <path d="M101 75q3-3 10 3l-8 6-8-6Z" fill="#ffac39" stroke-width="2"/>
      <path d="M75 82h7m41 0h7" stroke="#ffb080" stroke-width="5"/>
      <path d="${won ? 'M62 101C32 65 15 69 36 100q8 12 22 14' : 'M57 95q-12 20 13 29c24 6 1-21 1-21'}" fill="#419781"/>
      <g class="lp-flag">
        ${handProp(state)}
        <path d="M139 112q23 7 25-15c1-11-12-11-22 2" fill="#419781"/>
      </g>
      ${state === 'breakthrough' ? '<path d="M75 45 64 16l20 6L94 4l11 18 20-9-8 29Z" fill="#ffcd4f"/><path d="m91 30 4-6 5 6-5 6Z" fill="#f57635" stroke="none"/>' : ''}
    </g>
  </svg>`;
  return bird;
}

function mathText(text) {
  const body = element('div', 'lp-text');
  const lines = text.split('\n');
  let table;
  for (const line of lines) {
    if (!line.includes(' │ ')) {
      table = null;
      body.append(element('p', '', line));
      continue;
    }
    if (!table) {
      table = element('table');
      const scroller = element('div', 'lp-table', table);
      scroller.tabIndex = 0;
      scroller.setAttribute('role', 'region');
      scroller.setAttribute('aria-label', '数据表格，可横向滚动');
      body.append(scroller);
    }
    const cellType = table.rows.length ? 'td' : 'th';
    const row = table.insertRow();
    for (const cell of line.split(' │ ')) row.append(element(cellType, '', cell));
  }
  return body;
}

function problem(question, isExample = false) {
  const body = element('div', 'lp-problem', mathText(question.prompt));
  if (question.diagram) {
    const image = element('img', 'lp-image');
    image.alt = isExample ? '类似例题配图' : '本题配图';
    const failure = () => image.replaceWith(element('p', 'lp-error', '配图未能显示，可以返回地图重新打开这道题。'));
    image.addEventListener('error', failure, { once: true });
    body.append(image);
    if (/^data:image\/(?:png|jpeg|gif|webp|svg\+xml);base64,/i.test(question.diagram)) image.src = question.diagram;
    else failure();
  }
  return body;
}

function solution(question) {
  const body = element('div', 'lp-solution');
  if (question.steps.length) {
    const steps = element('ol');
    for (const step of question.steps) steps.append(element('li', '', mathText(step)));
    body.append(steps);
  }
  if (question.answer) body.append(element('div', 'lp-answer', element('strong', '', '参考答案'), mathText(question.answer)));
  return body;
}

function focusOn(node) {
  node.tabIndex = -1;
  node.focus({ preventScroll: true });
  node.scrollIntoView({ block: 'nearest' });
}

function help(question, prompt) {
  const tools = element('div', 'lp-tools');
  const panel = element('section', 'lp-panel');
  panel.hidden = true;
  const close = () => {
    panel.hidden = true;
    panel.replaceChildren();
    for (const tool of tools.children) tool.setAttribute('aria-expanded', 'false');
  };
  function add(label, symbol, title, content) {
    const toggle = button(label, () => {
      const open = toggle.getAttribute('aria-expanded') === 'true';
      close();
      if (open) return;
      toggle.setAttribute('aria-expanded', 'true');
      const heading = element('h2', '', title);
      panel.append(heading, ...content(), button('我再试试', () => {
        close();
        focusOn(prompt);
      }, 'retry', 'lp-again'));
      panel.hidden = false;
      focusOn(heading);
      if (panel.offsetHeight < window.innerHeight * .7) panel.scrollIntoView({ block: 'nearest' });
    }, symbol);
    toggle.setAttribute('aria-expanded', 'false');
    tools.append(toggle);
  }
  if (question.hint) add('看提示', 'hint', '想想第一步', () => [mathText(question.hint)]);
  if (question.example) add('类似例题', 'example', '类似例题', () => [problem(question.example, true), solution(question.example)]);
  if (question.steps.length || question.answer) add('展开解法', 'solution', '本题完整解法', () => [solution(question)]);
  const area = element('div', 'lp-help', tools, panel);
  area.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || panel.hidden) return;
    const opener = tools.querySelector('[aria-expanded="true"]');
    close();
    opener.focus();
  });
  return area;
}

function locate(map, id) {
  return map.methods.find(method => method.taught && method.questions.some(item => item.id === id));
}

function medalCard({ term, chapter, chapterTitle }, medal) {
  const summary = element('summary', '', element('strong', '', `收到了${medal.name}`),
    element('span', 'lp-fold', '收起'), element('span', 'lp-unfold', '展开'));
  const card = element('details', 'lp-medal', summary,
    element('div', 'lp-keepsake', medalIcon(term, chapter), element('div', '',
      element('p', 'lp-chapter', `${chapterTitle} · 本章当前开放的练习已完成`), element('p', '', medal.text))));
  card.open = true;
  return card;
}

function resultView(root, action, method, { map, breakthrough, newMedal }, id, previous, go) {
  const learned = action === 'learn';
  const count = method.questions.filter(item => item.status === 'learned').length;
  const index = method.questions.findIndex(item => item.id === id);
  const remaining = method.questions.slice(index + 1).concat(method.questions.slice(0, index));
  const next = remaining.find(item => item.status === 'new');
  const another = remaining.find(item => item.status === 'retry');
  const review = previous === 'learned';
  const headline = learned ? (review ? '这道题，复习好了！' : '这道题，你学会了！') : '这道题，先留着。';
  const heading = element('h1', '', headline);
  const state = review ? 'review' : !learned ? 'leave' : breakthrough ? 'breakthrough' : 'learn';
  const card = element('section', `lp-sheet lp-result lp-${state}${learned && !review ? ' lp-won' : ''}`);
  const scene = element('div', 'lp-scene', companion(state));
  card.append(scene);
  if (breakthrough) card.append(element('strong', 'lp-badge', icon('star'), '我学会的难题'));
  card.append(heading);
  if (learned) {
    if (breakthrough) card.append(element('p', 'lp-story', '上一次留下的这道题，现在已经会了。'));
    const achievement = count === 1 && !review ? '方法点亮' : '已点亮的方法';
    const summary = count === method.questions.length ? `这组 ${count} 道题都学会了！` : `这个方法，你已学会 ${count} 道题`;
    card.append(element('div', 'lp-method', element('strong', '', icon('star'), achievement),
      element('h2', '', method.title), element('p', '', summary)));
    // Only this submission can announce an award. The saved collection also includes older medals.
    if (newMedal && newMedal.term === method.term && newMedal.chapter === method.chapter) {
      const medal = getChapterMedal(method.term, method.chapter);
      if (medal) card.append(medalCard(method, medal));
    }
  } else {
    card.append(element('p', 'lp-story', '已经插上橙旗，可以在「再次探索」里找到它。'));
  }
  const actions = element('div', 'lp-actions');
  if (next || another) {
    actions.append(button(next ? '探索下一题' : '探索另一道橙旗题', () => go('play', (next || another).id), 'next', 'lp-primary'));
  }
  const following = nextLevelId(gameLevels(map), `${method.term}:${method.id}`);
  if (following) actions.append(button('看看下一关', () => go('map', following), null, next || another ? '' : 'lp-primary'));
  actions.append(button(learned ? '我的成长' : '再次探索', () => go(learned ? 'growth' : 'retry'), null,
    next || another || following ? '' : 'lp-primary'));
  actions.append(button('返回学习地图', () => go('map')));
  card.append(actions, button(learned ? '再练这道题' : '继续这道题', () => go('play', id), 'retry', 'lp-link'));
  root.replaceChildren(card);
  focusOn(heading);
  root.scrollIntoView({ block: 'start' });
}

export function renderPlay(host, { map, question, act, go }) {
  const id = question.id;
  const method = locate(map, id);
  const root = element('div', 'learn-play');
  const back = button('返回学习地图', () => go('map'), 'back', 'lp-link');
  if (!method) {
    const title = element('h1', '', '这道题不在可练范围内');
    root.append(title, back);
    host.replaceChildren(root);
    focusOn(title);
    return;
  }
  const index = method.questions.findIndex(item => item.id === id);
  const previous = method.questions[index].status;
  const review = previous === 'learned';
  const label = review ? '复习' : previous === 'retry' ? '再次探索' : '纸笔探索';
  const meta = `${method.chapterTitle} · 第 ${index + 1} 题`;
  const title = element('h1', '', method.title);
  const intro = element('div', 'lp-intro', element('div', '', element('strong', 'lp-label', label), title,
    element('p', '', '拿出纸和笔，写下你的思路。')), companion('play'));
  const prompt = problem(question);
  const card = element('section', 'lp-sheet', intro, prompt, help(question, prompt));
  const message = element('p', 'lp-error');
  message.setAttribute('role', 'alert');
  const status = element('p', 'lp-status');
  status.setAttribute('role', 'status');
  const learn = button(review ? '复习完成' : '我学会了', () => save('learn'), 'learn', 'lp-primary');
  const actions = element('div', 'lp-actions', learn);
  if (!review) actions.prepend(button('先留着', () => save('leave'), 'leave'));
  const choice = review ? '这道题已经学会了，复习不会重复计数。' : '这道题，学会了吗？由你决定。';
  card.append(element('div', 'lp-choice', element('p', '', choice), actions, status, message));
  root.append(element('div', 'lp-top', back, element('span', '', meta)), card);
  host.replaceChildren(root);
  focusOn(title);
  root.scrollIntoView({ block: 'start' });

  async function save(action) {
    if (learn.disabled || root.parentNode !== host) return;
    learn.disabled = back.disabled = actions.inert = true;
    actions.setAttribute('aria-busy', 'true');
    status.textContent = '正在保存…';
    message.textContent = '';
    try {
      const result = await act(action, id);
      if (root.parentNode !== host) return;
      const updated = locate(result.map, id);
      const expected = action === 'learn' ? 'learned' : 'retry';
      if (!updated?.questions.some(item => item.id === id && item.status === expected)) {
        throw Error('未能确认保存，请重新读取学习地图。');
      }
      resultView(root, action, updated, result, id, previous, go);
    } catch (error) {
      if (root.parentNode !== host) return;
      learn.disabled = back.disabled = actions.inert = false;
      actions.removeAttribute('aria-busy');
      status.textContent = '';
      message.textContent = error?.message || '未能确认保存，请再试一次，或返回地图查看。';
      (action === 'learn' ? learn : actions.firstElementChild).focus({ preventScroll: true });
      message.scrollIntoView({ block: 'nearest' });
    }
  }
}
