import { getChapterMedal, medalIcon } from './medals.js';

// Keep the teaching order, chest numbers and original question positions from the map.
export function growthCollection(levels) {
  const collection = { lit: 0, learned: 0, retry: 0, breakthroughs: 0, groups: [] };
  for (const level of levels) {
    if (!level.open || (!level.learned && !level.retry)) continue;
    const group = { level, learned: [], retry: [], breakthroughs: [] };
    level.questions.forEach(({ id, status, breakthrough }, index) => {
      if (status !== 'learned' && status !== 'retry') return;
      const item = { id, number: index + 1, last: id === level.lastId, hard: status === 'learned' && !!breakthrough };
      group[status].push(item);
      if (item.hard) group.breakthroughs.push(item);
    });
    if (group.learned.length) collection.lit++;
    collection.learned += group.learned.length;
    collection.retry += group.retry.length;
    collection.breakthroughs += group.breakthroughs.length;
    collection.groups.push(group);
  }
  return collection;
}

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

function badge(retry) {
  const icon = element('span', retry ? 'gm-flag' : 'gm-star', retry ? '⚑' : '✦');
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function medalCollection(chapters, showMedal) {
  const grid = element('ul', 'gm-medals');
  grid.setAttribute('aria-label', '章节勋章');
  for (const chapter of chapters) {
    const medal = getChapterMedal(chapter.term, chapter.chapter);
    if (!medal) continue;
    const item = button(chapter.title, 'gm-medal', () => showMedal(chapter, medal));
    item.prepend(medalIcon(chapter.term, chapter.chapter, { small: true }));
    item.disabled = !chapter.earnedAt;
    item.title = `${chapter.title} · ${item.disabled ? '未获得' : `已获得 ${medal.name}`}`;
    item.setAttribute('aria-label', item.title);
    if (!item.disabled) item.setAttribute('aria-haspopup', 'dialog');
    grid.append(element('li', '', item));
  }
  return grid;
}

// Opening a method here just locates its chest. Only question buttons open an exercise.
export function growthPanel(levels, { chapters, showMedal, locate, play, currentId, retry = false, onView, getDungeon }) {
  const data = growthCollection(levels);
  const panel = element('div', 'gm-growth');
  const summary = element('p', 'gm-growth-summary');
  const list = element('div', 'gm-growth-list');
  const rows = new Map();
  const all = button('全部已学会', '', () => display('learned'));
  const hard = button(`我学会的难题 ${data.breakthroughs}`, '', () => display('breakthroughs'));
  hard.prepend(badge(false));
  panel.append(summary);
  let medals;
  const prefix = getDungeon?.()?.enabled ? '主线 · ' : '';
  if (retry) summary.append(badge(true), `${prefix}${data.retry} 道橙旗题`);
  else {
    const earned = chapters.filter(chapter => chapter.earnedAt).length;
    medals = button(`勋章 ${earned}/${chapters.length}`, '', () => display('medals'));
    panel.append(element('div', 'gm-growth-filters', all, hard, medals));
    panel.openMedals = () => {
      display('medals');
      medals.focus({ preventScroll: true });
    };
    // Let arrow keys scroll even a collection with no earned buttons yet.
    list.onkeydown = event => { if (event.target === list) event.stopPropagation(); };
  }
  panel.append(list);

  function empty(filter) {
    const [title, text] = filter === 'retry' ? ['还没有橙旗题', '想再试试的题，可以选「先留着」。'] :
      filter === 'breakthroughs' ? ['这里收藏你学会的难题', '橙旗题学会后，会在这里点亮一颗星。'] :
        ['还没有学会的题目', '选过「我学会了」的题，可以在这里复习。'];
    return element('div', 'gm-growth-empty', element('strong', '', prefix + title), element('p', '', text),
      button('回到学习地图', '', () => onView('map')));
  }

  // The map remains mounted while the child visits the dungeon. Refresh this section on return.
  const extra = element('section', 'gm-dungeon-progress');
  panel.refreshDungeon = fromDungeon => {
    const dungeon = getDungeon?.();
    if (!dungeon?.enabled) return;
    const practices = dungeon.stages.flatMap(stage => stage.tasks.slice(1));
    const learned = practices.filter(q => q.status === 'learned').length;
    const lit = dungeon.stages.filter(stage => stage.tasks.slice(1).every(q => q.status === 'learned')).length;
    const waiting = practices.filter(q => q.status === 'retry').length;
    extra.replaceChildren(button('一元一次方程 · 专题副本　›', 'gm-dungeon-link', () => onView('dungeon')));
    if (retry) {
      if (!waiting) extra.append(element('small', '', '暂无专题橙旗题'));
      for (const stage of dungeon.stages) {
        stage.tasks.slice(1).forEach((task, index) => {
          if (task.status !== 'retry') return;
          const label = `${stage.title} · ${index ? '关底挑战' : '跟练'}`;
          const item = button(label, 'gm-growth-question', () => onView('dungeon', task.id));
          item.prepend(badge(true));
          extra.append(item);
        });
      }
    } else {
      extra.append(element('span', '', `已点亮 ${lit}/${dungeon.stages.length} 关 · 已学会 ${learned}/${practices.length} 题`));
    }
    if (fromDungeon) {
      // A previous visit may have left a medal filter or a main-map row in view.
      if (!retry && all.getAttribute('aria-pressed') !== 'true') display('learned');
      list.scrollTop = 0;
    }
  };

  function display(filter) {
    all.setAttribute('aria-pressed', String(filter === 'learned'));
    hard.setAttribute('aria-pressed', String(filter === 'breakthroughs'));
    medals?.setAttribute('aria-pressed', String(filter === 'medals'));
    list.replaceChildren();
    rows.clear();
    if (filter === 'medals') {
      summary.textContent = '完成本章当前开放的练习，收藏一枚勋章。';
      list.tabIndex = 0;
      list.setAttribute('role', 'region');
      list.setAttribute('aria-label', '勋章收藏，可滚动查看');
      list.append(medalCollection(chapters, showMedal));
      list.scrollTop = 0;
      return;
    }
    list.removeAttribute('tabindex');
    list.removeAttribute('role');
    list.removeAttribute('aria-label');
    if (!retry) summary.textContent = `${prefix}点亮 ${data.lit} 个方法 · 已学会 ${data.learned} 题`;
    if (prefix && filter !== 'breakthroughs') list.append(extra);
    for (const group of data.groups) {
      const items = group[filter];
      if (!items.length) continue;
      const { level } = group;
      const name = `#${level.pos} ${level.title}`;
      const heading = button(element('span', '', element('small', '', level.chapterTitle), name),
        'gm-growth-locate', () => locate(level.id));
      heading.append(element('span', '', '定位'));
      heading.setAttribute('aria-label', `定位宝箱 · ${level.chapterTitle} · ${name}`);
      const questions = element('div', 'gm-growth-questions');
      const row = element('article', 'gm-growth-row', heading, questions);
      const entry = { row, heading };
      for (const item of items) {
        const action = retry ? '再次探索' : '复习';
        const label = `${action}第 ${item.number} 题`;
        const chip = button(label, 'gm-growth-question', () => play(item.id));
        if (retry || item.hard) chip.prepend(badge(retry));
        if (item.last) {
          chip.append(element('small', '', '上一次'));
          entry.last = chip;
        }
        chip.setAttribute('aria-label', `${label} · ${name}${item.hard ? ' · 我学会的难题' : ''}${item.last ? ' · 上一次' : ''}`);
        questions.append(chip);
      }
      rows.set(level.id, entry);
      list.append(row);
    }
    if (!rows.size) list.append(empty(filter));
    list.scrollTop = 0;
    panel.highlight(currentId);
  }

  // Scroll only the collection, without moving the page or changing the game selection.
  panel.highlight = id => {
    rows.get(currentId)?.heading.removeAttribute('aria-current');
    currentId = id;
    const entry = rows.get(id);
    if (!entry) return;
    entry.heading.setAttribute('aria-current', 'location');
    if (!list.clientHeight) return;
    const area = list.getBoundingClientRect();
    const head = entry.row.getBoundingClientRect();
    const target = (entry.last || entry.heading).getBoundingClientRect();
    if (head.top < area.top || target.bottom > area.bottom) {
      list.scrollTop += Math.max(head.top - area.top, target.bottom + 6 - area.bottom);
    }
  };
  const justLearnedHard = data.groups.some(group => group.level.id === currentId && group.breakthroughs.some(item => item.last));
  display(retry ? 'retry' : justLearnedHard ? 'breakthroughs' : 'learned');
  return panel;
}
