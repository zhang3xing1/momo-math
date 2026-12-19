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

// Opening a method here just locates its chest. Only question buttons open an exercise.
export function growthPanel(levels, { locate, play, currentId, retry = false, onView }) {
  const data = growthCollection(levels);
  const panel = element('div', 'gm-growth');
  const list = element('div', 'gm-growth-list');
  const rows = new Map();
  const all = button('全部已学会', '', () => display('learned'));
  const hard = button(`我学会的难题 ${data.breakthroughs}`, '', () => display('breakthroughs'));
  hard.prepend(badge(false));
  if (retry) {
    panel.append(element('p', 'gm-growth-summary', badge(true), `${data.retry} 道橙旗题`));
  } else {
    panel.append(element('p', 'gm-growth-summary', `点亮 ${data.lit} 个方法 · 已学会 ${data.learned} 题`),
      element('div', 'gm-growth-filters', all, hard));
  }
  panel.append(list);

  function empty(filter) {
    const [title, text] = filter === 'retry' ? ['还没有橙旗题', '想再试试的题，可以选「先留着」。'] :
      filter === 'breakthroughs' ? ['这里收藏你学会的难题', '橙旗题学会后，会在这里点亮一颗星。'] :
        ['还没有学会的题目', '选过「我学会了」的题，可以在这里复习。'];
    return element('div', 'gm-growth-empty', element('strong', '', title), element('p', '', text),
      button('回到学习地图', '', () => onView('map')));
  }

  function display(filter) {
    all.setAttribute('aria-pressed', String(filter === 'learned'));
    hard.setAttribute('aria-pressed', String(filter === 'breakthroughs'));
    list.replaceChildren();
    rows.clear();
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
