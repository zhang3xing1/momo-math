import { growthPanel } from './growth.js';
import { getChapterMedal, medalIcon } from './medals.js';

function element(tag, className, ...children) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

function button(label, className, click) {
  const node = element('button', className, label);
  node.type = 'button';
  node.onclick = click;
  return node;
}

function phaseName(level) {
  if (!level.open) return level.taught ? '暂无可练' : '未开放';
  return { idle: '未探索', progress: '探索中', done: '全部学会' }[level.phase];
}

function progress(level) {
  return level.open ? `已学会 ${level.learned} / 可练 ${level.total}` : phaseName(level);
}

function flag(count) {
  const icon = element('span', 'gm-flag', '⚑');
  icon.setAttribute('role', 'img');
  icon.title = count ? `再次探索 ${count} 题` : '橙旗';
  icon.setAttribute('aria-label', icon.title);
  return icon;
}

function compass() {
  const icon = element('span', 'gm-compass');
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = `<svg viewBox="0 0 32 32" fill="none">
    <circle cx="16" cy="16" r="13" stroke="currentColor" stroke-width="1.7"/>
    <path stroke="currentColor" stroke-width="2" d="M16 1v5m0 20v5M1 16h5m20 0h5"/>
    <path fill="currentColor" d="m24 8-5 11-6-6Z"/><path fill="#fffbea" d="m8 24 5-11 6 6Z"/>
    <circle cx="16" cy="16" r="1.6" fill="#173f36"/></svg>`;
  return icon;
}

function levelRow(level, locate) {
  const title = element('span', 'gm-name', level.title);
  if (level.inTeachingRoute && level.extension) title.append(element('small', 'gm-extra', '拓展'));
  if (level.recommended) title.append(element('small', 'gm-badge', compass(), '推荐'));
  const row = button(element('span', 'gm-number', String(level.pos)), 'gm-row', () => locate(level.id));
  row.dataset.phase = level.phase;
  row.title = `${level.methodId} · ${level.title} · ${progress(level)}`;
  const state = element('span', 'gm-state', phaseName(level));
  if (level.open) state.append(element('span', 'gm-count', `${level.learned}/${level.total}`));
  if (level.retry) state.prepend(flag(level.retry));
  row.append(title, state);
  return row;
}

function chapterHeading(chapter) {
  const title = element('span', 'gm-chapter-title', chapter.title);
  const medal = chapter.earnedAt && getChapterMedal(chapter.term, chapter.chapter);
  if (medal) {
    const mark = element('span', 'gm-chapter-medal', medalIcon(chapter.term, chapter.chapter, { small: true }));
    mark.title = `已获得勋章 · ${medal.name}`;
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', mark.title);
    title.append(mark);
  }
  const summary = element('summary', '', title,
    element('small', '', `${chapter.methodCount} 个方法`));
  if (chapter.openMethods) {
    const stats = element('small', 'gm-chapter-stats', `可练 ${chapter.openMethods} 个方法`);
    if (chapter.litMethods) stats.append(element('span', 'gm-lit', `点亮 ${chapter.litMethods} 个`));
    if (chapter.retryQuestions) stats.append(element('span', '', flag(), ` ${chapter.retryQuestions} 题`));
    summary.append(stats);
  }
  return summary;
}

function buildLocator(root, chapters, levels, locate) {
  const panel = root.querySelector('.gm-catalogue');
  const count = root.querySelector('.gm-list [role="status"]');
  const search = panel.querySelector('input[type="search"]');
  const available = panel.querySelector('input[type="checkbox"]');
  const scroller = panel.querySelector('.gm-scroll');
  const empty = panel.querySelector('.gm-empty');
  const entries = new Map();
  let selected;

  // Keep the entire catalogue searchable, mounting buttons only for expanded chapters.
  const groups = chapters.map(chapter => {
    const heading = chapterHeading(chapter);
    const group = element('details', '', heading);
    const list = levels.filter(level => level.chapterKey === chapter.key).map(level => {
      const text = [level.title, level.methodId, chapter.title, `第${chapter.chapter}章`].join(' ').toLowerCase();
      const entry = { level, text, group, populate, shown: true };
      entries.set(level.id, entry);
      return entry;
    });
    function populate() {
      if (group.childElementCount > 1) return;
      for (const entry of list) {
        entry.row = levelRow(entry.level, locate);
        entry.row.hidden = !entry.shown;
        group.append(entry.row);
      }
    }
    group.ontoggle = () => { if (group.open) populate(); };
    // Retain native summary keyboard activation without moving the game character.
    heading.onkeydown = event => event.stopPropagation();
    scroller.append(group);
    return { key: chapter.key, group, list, populate };
  });

  function reveal() {
    if (!selected?.shown || !selected.group.open || !scroller.clientHeight) return;
    const item = selected.row.getBoundingClientRect();
    const area = scroller.getBoundingClientRect();
    const header = selected.group.firstChild.offsetHeight;
    if (item.top < area.top + header || item.bottom > area.bottom) {
      scroller.scrollTop += item.top - area.top - Math.max(header, (area.height + header - item.height) / 2);
    }
  }

  function filter() {
    const query = search.value.trim().toLowerCase();
    const number = /^#?\d+$/.test(query) ? Number(query.replace('#', '')) : null;
    const filtered = Boolean(query || available.checked);
    let shown = 0;
    for (const { group, list, populate } of groups) {
      const before = shown;
      for (const entry of list) {
        entry.matchesSearch = number === null ? entry.text.includes(query) : entry.level.pos === number;
        entry.shown = entry.matchesSearch && (!available.checked || entry.level.open);
        if (entry.row) entry.row.hidden = !entry.shown;
        if (entry.shown) shown++;
      }
      group.hidden = before === shown;
      group.open = !group.hidden && (filtered || group === selected?.group);
      if (group.open) populate();
    }
    count.textContent = filtered ? `${shown} / ${levels.length}` : `${chapters.length} 章 · ${levels.length} 个方法`;
    empty.hidden = shown !== 0;
    scroller.scrollTop = 0;
    if (!filtered) reveal();
  }

  search.oninput = available.onchange = filter;
  filter();
  const observer = window.ResizeObserver && new ResizeObserver(reveal);
  observer?.observe(scroller);
  function highlight(id) {
    selected?.row?.removeAttribute('aria-current');
    selected?.group.classList.remove('gm-here');
    selected = entries.get(id);
    if (!selected) return;
    if (!selected.shown) {
      if (!selected.matchesSearch) search.value = '';
      if (!selected.level.open) available.checked = false;
      filter();
    }
    selected.group.open = true;
    selected.group.classList.add('gm-here');
    selected.populate();
    selected.row.setAttribute('aria-current', 'location');
    reveal();
  }
  function locateChapter(key) {
    const { list } = groups.find(group => group.key === key);
    // Keep matching filters, even when all practice in an earned chapter has since closed.
    const target = list.find(entry => entry.shown && entry.level.open) ?? list.find(entry => entry.shown)
      ?? list.find(entry => entry.level.open) ?? list.find(entry => entry.matchesSearch) ?? list[0];
    locate(target.level.id);
    // Start the catalogue at this chapter, keeping the selected chest in view if it is farther down.
    scroller.scrollTop += target.group.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    reveal();
    target.row.focus({ preventScroll: true });
  }
  return { highlight, reveal, locateChapter, disconnect: () => observer?.disconnect() };
}

function methodPanel(level, play) {
  const lastIndex = level.questions.findIndex(q => q.id === level.lastId);
  const saved = level.questions[lastIndex];
  const next = saved && saved.status !== 'learned' ? saved :
    level.questions.find(q => q.status !== 'learned') || saved || level.questions[0];
  const label = next.status === 'learned' ? '复习' : next === saved || level.phase === 'progress' ? '继续探索' : '开始探索';
  const subtitle = `${level.chapterTitle}${level.inTeachingRoute && level.extension ? ' · 拓展' : ''} · ${phaseName(level)}`;
  const stats = element('p', 'gm-stats', element('strong', '', progress(level)));
  if (level.retry) stats.append(element('span', '', flag(level.retry), `再次探索 ${level.retry} 题`));
  const choices = element('div', 'gm-choices');
  const statusNames = { new: '未探索', learned: '已学会 · 复习', retry: '再次探索' };
  level.questions.forEach((question, index) => {
    const item = button(`第 ${index + 1} 题`, `gm-${question.status}`, () => play(question.id));
    item.append(element('small', '', statusNames[question.status]));
    choices.append(item);
  });
  const pick = button('自己挑题', '', () => {
    choices.hidden = !choices.hidden;
    pick.textContent = choices.hidden ? '自己挑题' : '收起题目';
    pick.setAttribute('aria-expanded', String(!choices.hidden));
  });
  choices.hidden = true;
  pick.setAttribute('aria-expanded', 'false');
  const actions = element('div', 'gm-actions', button(label, 'gm-primary', () => play(next.id)), pick);
  if (saved === next) stats.append(`上一次 · 第 ${lastIndex + 1} 题`);
  else if (saved) actions.append(button(`复习第 ${lastIndex + 1} 题`, '', () => play(saved.id)));
  return [element('p', 'gm-subtitle', subtitle), element('h2', '', `#${level.pos} ${level.title}`), stats, actions, choices];
}

export function mountGame(host, { levels, chapters, focusId, recommendedId, onPlay, onSelect, onFallback,
  view = 'map', onView, getDungeon }) {
  if (!levels.length) return onFallback();
  const root = element('div', 'gm-map');
  root.innerHTML = `
    <div class="gm-stage">
      <div class="gm-scene" tabindex="-1" role="group" aria-label="宝箱地图，可用方向键移动"></div>
      <button type="button" class="gm-help" aria-label="地图说明">?</button>
      <div class="gm-label" hidden></div>
      <button type="button" class="gm-character" aria-expanded="false" aria-controls="gm-character-panel"><img src="/game/pet-collie.png" alt="" width="30" height="23"><span>人物</span></button>
      <section class="gm-character-panel" id="gm-character-panel" aria-label="人物面板" hidden>
        <header><h2>人物</h2><button type="button" class="gm-character-close" aria-label="关闭人物面板">×</button></header>
        <div class="gm-character-hero"><span class="gm-character-avatar" aria-hidden="true"></span><div><strong>小禾</strong><small>地图上的主人公</small></div></div>
        <h3>宠物 · 小边牧</h3>
        <figure><img src="/game/pet-collie-ref.png" alt="小边牧：深灰的头和背，脸上有白色鼻梁纹，白色胸腹和腿，尾巴上翘、尾尖白色" width="240" height="180"><figcaption>一直跟在主人公身后</figcaption></figure>
      </section>
      <div class="gm-enter" hidden><span aria-live="polite"></span><button type="button" class="gm-primary"></button></div>
    </div>
    <aside class="gm-list" aria-label="章节目录">
      <header><h2>章节目录</h2><small role="status"></small><button type="button">收起 ›</button></header>
      <div class="gm-catalogue">
        <div class="gm-filter">
          <input type="search" placeholder="搜索编号、方法或章节" aria-label="搜索编号、方法或章节" autocomplete="off">
          <label><input type="checkbox">只看可练</label>
        </div>
        <div class="gm-scroll"><p class="gm-empty" hidden>没有符合的关卡</p></div>
      </div>
    </aside>
    <button type="button" class="gm-expand" hidden>‹ 章节目录</button>
    <dialog></dialog>`;
  host.replaceChildren(root);
  const stage = root.querySelector('.gm-stage');
  if (getDungeon?.()?.enabled) {
    const gate = button('专题副本', 'gm-dungeon-gate', () => onView('dungeon'));
    gate.title = '一元一次方程 · 12 个专题';
    gate.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 42 36" width="36" height="32" aria-hidden="true"
      stroke="#51351f" stroke-width="1.5" stroke-linejoin="round">
      <path fill="#f7d594" d="M3 33V13h9v6h5v-4h8v4h5v-6h9v20Z"/>
      <path fill="#c96436" d="M1 14 7 2l7 12Zm27 0 7-12 6 12Z"/>
      <path fill="#12483e" d="M16 33v-6a5 5 0 0 1 10 0v6ZM7 17v5m28-5v5"/>
      <path fill="#ffe064" d="M19 15V2l10 4-10 4"/></svg>`);
    stage.append(gate);
  }
  const container = root.querySelector('.gm-scene');
  const dialog = root.querySelector('dialog');
  const label = root.querySelector('.gm-label');
  const bar = root.querySelector('.gm-enter');
  const enter = bar.querySelector('button');
  const byId = new Map(levels.map(level => [level.id, level]));
  const recommended = byId.get(recommendedId);
  let scene, current, disposed = false;
  const locator = buildLocator(root, chapters, levels, locate);
  const panel = root.querySelector('.gm-list');
  const collapse = panel.querySelector('header button');
  const expand = root.querySelector('.gm-expand');
  const titles = { map: '章节目录', retry: '再次探索', growth: '我的成长' };
  const panes = new Map([['map', panel.querySelector('.gm-catalogue')]]);

  // Keep the same scene, selection, search and collection state while browsing the side panel.
  function setView(next, fromDungeon = false) {
    if (disposed || !Object.hasOwn(titles, next)) return;
    if (!panes.has(next)) {
      const pane = growthPanel(levels, { chapters, showMedal, locate, play: onPlay, currentId: current?.id,
        retry: next === 'retry', onView: onView ?? setView, getDungeon });
      panes.set(next, pane);
      panel.append(pane);
    }
    view = next;
    for (const [key, pane] of panes) pane.hidden = key !== view;
    panel.hidden = false;
    expand.hidden = true;
    expand.textContent = `‹ ${titles[view]}`;
    panel.setAttribute('aria-label', titles[view]);
    panel.querySelector('h2').textContent = titles[view];
    panel.querySelector('header small').hidden = view !== 'map';
    if (view === 'map') locator.reveal();
    else {
      const pane = panes.get(view);
      pane.highlight(current?.id);
      pane.refreshDungeon(fromDungeon);
    }
  }
  collapse.onclick = () => {
    panel.hidden = true;
    expand.hidden = false;
    expand.focus({ preventScroll: true });
  };
  expand.onclick = () => {
    setView(view);
    collapse.focus({ preventScroll: true });
  };
  const guide = recommended ? button(compass(), 'gm-guide', () => locate(recommended.id)) : element('div', 'gm-guide');
  if (recommended) {
    guide.append(element('strong', '', '推荐'), element('span', 'gm-destination', recommended.title));
    guide.title = `定位推荐关卡 · ${recommended.chapterTitle} · ${recommended.title}`;
    guide.setAttribute('aria-label', guide.title);
  } else {
    guide.append(compass(), levels.some(level => level.open) ? '自由探索' : '暂无可练题目');
  }
  stage.append(guide);
  const saved = levels.find(level => level.lastId);
  const resume = saved && button(`上一次 #${saved.pos}`, 'gm-resume', () => locate(saved.id));
  if (resume) {
    resume.title = `定位上一次 · ${saved.chapterTitle} · ${saved.title}`;
    resume.setAttribute('aria-label', `${resume.title} · #${saved.pos}`);
    stage.append(resume);
  }

  function locate(id) {
    container.focus({ preventScroll: true });
    // Re-selecting the same chest can still need to clear a conflicting filter.
    if (current?.id === id) locator.highlight(id);
    if (scene) scene.locate(id);
    else onFocus(byId.get(id));
  }

  function showPanel(title, contents, backLabel = '← 返回地图') {
    if (dialog.open) return;
    container.inert = true;
    dialog.setAttribute('aria-label', title);
    dialog.replaceChildren(button(backLabel, 'gm-back', () => dialog.close()), ...contents);
    dialog.showModal();
    dialog.scrollTop = 0;
  }

  function showMedal(chapter, medal) {
    const date = element('time', '', new Date(chapter.earnedAt).toLocaleDateString('zh-CN', { dateStyle: 'long' }));
    date.dateTime = chapter.earnedAt;
    const back = button('回到这一章', 'gm-primary', () => {
      dialog.close();
      (onView ?? setView)('map');
      locator.locateChapter(chapter.key);
    });
    showPanel(medal.name, [element('div', 'gm-medal-detail', medalIcon(chapter.term, chapter.chapter),
      element('h2', '', medal.name), element('p', 'gm-subtitle', chapter.title, ' · ', date, ' 获得'),
      element('p', '', medal.text), back)], '← 返回勋章收藏');
  }

  dialog.onclose = () => { container.inert = dialog.open; };
  const characterButton = root.querySelector('.gm-character');
  const characterPanel = root.querySelector('.gm-character-panel');
  const characterClose = root.querySelector('.gm-character-close');
  function toggleCharacter(open) {
    characterPanel.hidden = !open;
    characterButton.setAttribute('aria-expanded', String(open));
    (open ? characterClose : characterButton).focus({ preventScroll: true });
  }
  characterButton.onclick = () => toggleCharacter(characterPanel.hidden);
  characterClose.onclick = () => toggleCharacter(false);
  characterPanel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.stopPropagation(); toggleCharacter(false); }
  });
  const learnerName = document.getElementById('learner-name')?.textContent?.trim();
  if (learnerName) characterPanel.querySelector('.gm-character-hero strong').textContent = learnerName;

  root.querySelector('.gm-help').onclick = () => showPanel('地图说明', [
    element('h2', '', '地图说明'),
    element('p', '', '指南针会按教学顺序推荐一个方法。点它可以定位，也可以在章节目录里自由选择。'),
    element('p', '', '点草地或用方向键、WASD 移动。点宝箱定位，再选「进入探索」挑题。'),
    element('p', '', '一个宝箱代表一个方法。合上表示未探索，半开表示探索中，全开表示可练的题都已学会。'),
    element('p', '', '学会一道题就能点亮这个方法。章节里的点亮数统计整章，搜索时也一样。'),
    element('p', '', '完成一章当前开放的练习，就能在「我的成长」里收藏这一章的勋章。'),
    element('p', '', flag(), ' 橙旗标记先留着的题，可以从「再次探索」找到它们。'),
    element('p', '', '还没讲过的方法显示「未开放」。已经讲过但没有开放题目的方法显示「暂无可练」。')]);

  function onEnter(id) {
    const level = byId.get(id);
    if (host.inert || !level?.open || disposed || dialog.open) return;
    showPanel(level.title, methodPanel(level, questionId => {
      dialog.close();
      onPlay(questionId);
    }));
  }

  enter.onclick = () => onEnter(current?.id);
  function onFocus(level, anchor) {
    if (disposed) return;
    if (level?.id !== current?.id) {
      current = level;
      locator.highlight(level?.id);
      if (view !== 'map') panes.get(view)?.highlight?.(level?.id);
      if (resume) {
        resume.hidden = level?.id === saved.id;
        guide.classList.toggle('gm-with-resume', !resume.hidden);
      }
      bar.hidden = !level;
      if (level) {
        onSelect?.(level.id);
        const name = `#${level.pos} ${level.title}`;
        label.replaceChildren(element('strong', '', name), element('small', '', progress(level)));
        if (level.retry) label.lastChild.append(' ', flag(), ` ${level.retry}`);
        bar.firstChild.textContent = `${level.chapterTitle} · ${name}`;
        enter.disabled = !level.open;
        enter.textContent = level.open ? '进入探索' : phaseName(level);
      }
    }
    label.hidden = !level;
    if (level && anchor) {
      const half = label.offsetWidth / 2 + 6;
      label.style.left = `${Math.max(half, Math.min(container.clientWidth - half, anchor.x))}px`;
      label.style.top = `${Math.max(label.offsetHeight + guide.offsetTop + guide.offsetHeight + 5, anchor.y)}px`;
    }
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    if (dialog.open) dialog.close();
    locator.disconnect();
    scene?.destroy();
    root.remove();
  }

  // The same controls and progress work when the browser lacks 3D support.
  function flatMap() {
    if (disposed) return;
    scene?.destroy();
    scene = null;
    stage.classList.add('gm-flat');
    container.replaceChildren(element('span', '', '可从章节目录选择方法'));
    if (!current) onFocus(byId.get(focusId) || recommended || levels[0]);
  }
  stage.classList.add('gm-flat');
  onFocus(byId.get(focusId) || recommended || levels[0]);
  setView(view);
  destroy.setView = setView;
  Object.defineProperty(destroy, 'view', { get: () => view });
  import('./scene.js').then(({ createScene }) => {
    if (disposed) return;
    scene = createScene(container, { levels, chapters, onFocus, onEnter, onError: flatMap });
    stage.classList.remove('gm-flat');
    scene.locate(current.id);
  }).catch(flatMap);
  return destroy;
}
