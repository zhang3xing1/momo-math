(() => {
  'use strict';

  const storageKey = 'momo-learning';
  function readAccess() {
    let access;
    if (location.hash) {
      const params = new URLSearchParams(location.hash.slice(1));
      history.replaceState(null, '', location.pathname + location.search);
      access = { id: params.get('id'), learnerKey: params.get('learnerKey') };
      try { sessionStorage.removeItem(storageKey); } catch {}
    } else {
      try { access = JSON.parse(sessionStorage.getItem(storageKey)); } catch {}
    }
    const { id, learnerKey } = access || {};
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id) ||
        typeof learnerKey !== 'string' || !learnerKey.trim()) return null;
    try { sessionStorage.setItem(storageKey, JSON.stringify({ id, learnerKey })); } catch {}
    return { id, learnerKey };
  }

  let access = readAccess();
  window.addEventListener('hashchange', () => {
    if (!location.hash) return;
    access = readAccess();
    location.reload();
  });
  const books = { '6a': '六上', '6b': '六下', '7a': '七上', '7b': '七下', '8a': '八上', '8b': '八下' };
  const views = { map: '学习地图', retry: '再来挑战', growth: '我的成长' };
  const statusNames = { new: '未挑战', retry: '再来挑战', learned: '已学会' };
  const methodSize = 5, questionSize = 10, collectionSize = 8;
  const escape = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const byId = id => document.getElementById(id);
  const getPage = (list, page, size) => list.slice(page * size, (page + 1) * size);
  const pageOf = (index, size) => Math.floor(Math.max(0, index) / size);
  const isLearned = question => question.status === 'learned';
  const isRetry = question => question.status === 'retry';
  let host, nav, feedback, map, chapters, questions, first, last;
  let view = 'map', term, chapter, query = '', methodPage = 0, picker = null, questionPage = 0;
  let collection = 'breakthrough', collectionPage = 0, busy = false;

  function indexMap(data) {
    map = data;
    const groups = new Map();
    questions = [];
    for (const [index, method] of map.methods.entries()) {
      const key = `${method.term}:${method.chapter}`;
      if (!groups.has(key)) groups.set(key, {
        term: method.term, chapter: method.chapter, title: method.chapterTitle, methods: [], taught: false
      });
      const group = groups.get(key);
      if (!method.taught) continue;
      group.taught = true;
      if (!method.questions.length) continue;
      const learned = method.questions.filter(isLearned).length;
      group.methods.push({ ...method, index, learned, retry: method.questions.filter(isRetry).length });
      method.questions.forEach((question, position) => questions.push({ ...question, method, position }));
    }
    chapters = [...groups.values()].sort((left, right) => left.chapter - right.chapter);
    const startingId = chapters.find(group => group.methods.length)?.methods[0].questions[0].id;
    first = questions.find(question => question.id === startingId);
    last = questions.find(question => question.id === map.lastId);
    byId('learner-name').textContent = map.name;
  }

  function locate(entry) {
    term = entry?.method.term ?? chapters.find(group => group.methods.length)?.term ?? '6a';
    chapter = entry?.method.chapter ?? defaultChapter(term);
    query = '';
    picker = null;
    methodPage = pageOf(currentGroup()?.methods.findIndex(method => method.id === entry?.method.id) ?? 0, methodSize);
  }

  function defaultChapter(book) {
    const groups = chapters.filter(group => group.term === book);
    return (groups.find(group => group.methods.length) || groups[0])?.chapter;
  }

  function currentGroup() {
    return chapters.find(group => group.term === term && group.chapter === chapter);
  }

  async function request(command) {
    let response;
    try {
      response = await fetch(`/api/flow/profiles/${access.id}/learn`, {
        method: command ? 'POST' : 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error',
        headers: { Authorization: `Bearer ${access.learnerKey}`, ...(command && { 'Content-Type': 'application/json' }) },
        body: command && JSON.stringify(command), signal: AbortSignal.timeout(20000)
      });
    } catch {
      throw Error('连接中断，请检查网络并重新读取存档。');
    }
    if (!response.ok) {
      const message = [401, 403].includes(response.status) ? '学习链接无法使用，请从教学档案重新进入或使用新的学习链接。'
        : response.status === 409 ? '存档已更新，请重新读取后再试。'
        : command && response.status < 500 ? '这道题可能已不在开放范围内，请重新读取地图。'
        : '暂时无法读取学习存档，请重试。';
      throw Error(message);
    }
    return response.json();
  }

  function setBusy(value, text = '') {
    busy = value;
    host.setAttribute('aria-busy', String(value));
    nav.inert = value;
    feedback.textContent = text;
  }

  function showError(error) {
    feedback.innerHTML = `<span>${escape(error.message)}</span><button data-lm="load">重新读取</button><button data-lm="dismiss">关闭</button>`;
  }

  async function act(action, id) {
    if (busy) throw Error('正在读取存档，请稍候。');
    setBusy(true, action === 'open' ? '正在打开题目…' : '正在保存…');
    try {
      const result = await request({ id, action, revision: map.revision });
      indexMap(result.map);
      locate(questions.find(question => question.id === id));
      return result;
    } catch (error) {
      showError(error);
      throw error;
    } finally {
      busy = false;
      host.setAttribute('aria-busy', 'false');
      nav.inert = false;
      if (!feedback.childElementCount) feedback.textContent = '';
    }
  }

  async function go(destination, id) {
    if (busy) return;
    if (destination === 'play') {
      setBusy(true, '正在准备练习…');
      try {
        const { renderPlay } = await import('/learn-play.js');
        setBusy(false);
        const { question } = await act('open', id ?? last?.id ?? first?.id);
        view = 'play';
        drawNav();
        document.title = '练习 · Momo 数学';
        window.scrollTo(0, 0);
        renderPlay(host, { map, question, act, go });
      } catch (error) {
        if (!feedback.childElementCount) {
          setBusy(false);
          showError(Error('练习没有打开，请重新读取后再试。'));
        }
      }
      return;
    }
    feedback.textContent = '';
    if (view !== destination) {
      collectionPage = 0;
      collection = 'breakthrough';
    }
    view = destination;
    render('h1');
    window.scrollTo(0, 0);
  }

  async function load() {
    if (busy) return;
    setBusy(true, '正在读取存档…');
    try {
      indexMap(await request());
      locate(last);
      view = 'map';
      render();
    } catch (error) {
      nav.hidden = true;
      host.innerHTML = empty('学习地图没有打开', error.message, '<button class="lm-primary" data-lm="load">重新读取</button>');
    } finally {
      setBusy(false);
    }
  }

  const icons = {
    map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15"/>',
    retry: '<path d="M5 21V4m0 1c5-5 10 4 16-1l-3 6 3 4c-6 5-11-4-16 1" fill="#fa923f" stroke="#af490e"/>',
    growth: '<path d="M12 21v-7C12 7 16 4 22 4c0 7-3 10-10 10Zm0 3C5 17 2 14 2 8c6 0 10 3 10 9Z"/>',
    new: '<circle cx="12" cy="12" r="8"/>',
    learned: '<path d="m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="#ffd76d" stroke="#85520b"/>',
    complete: '<path d="m4 12 5 5L20 6" stroke-width="3"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>'
  };
  function icon(name) {
    return `<svg class="lm-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
  }

  function drawNav() {
    nav.hidden = view === 'play';
    nav.innerHTML = Object.entries(views).map(([key, title]) =>
      `<button data-lm="${key}" ${key === view ? 'aria-current="page"' : ''}>${icon(key)}${title}</button>`).join('');
  }

  function playButton(id, label, style = 'lm-primary') {
    return `<button class="${style}" data-lm="play" data-id="${escape(id)}">${label}${icon('arrow')}</button>`;
  }

  function empty(title, detail, action = '') {
    return `<section class="lm-empty"><h2>${escape(title)}</h2><p>${escape(detail)}</p>${action}</section>`;
  }

  function pager(kind, page, length, size) {
    if (length <= size) return '';
    const count = Math.ceil(length / size);
    const label = { methods: '方法', questions: '题目', collection: '收藏' }[kind];
    return `<div class="lm-pager">
      <button data-lm="${kind}" data-page="${page - 1}" ${!page ? 'disabled' : ''}>上一页</button>
      <select data-page-kind="${kind}" aria-label="${label}页码">${Array.from({ length: count }, (_, index) =>
        `<option value="${index}" ${page === index ? 'selected' : ''}>${index + 1} / ${count}</option>`).join('')}</select>
      <button data-lm="${kind}" data-page="${page + 1}" ${page === count - 1 ? 'disabled' : ''}>下一页</button></div>`;
  }

  function locationLabel(entry) {
    return `${books[entry.method.term]} · 第 ${entry.method.chapter} 章 · 第 ${entry.position + 1} 题`;
  }

  function landscape() {
    return `<svg class="lm-landscape" viewBox="0 0 650 248" aria-hidden="true">
      <defs>
        <g id="lm-pine"><path d="M0 0v-28" stroke="#224e41" stroke-width="4"/><path d="M0-74-16-38h7L-21-14Q0-9 21-14L9-38h7Z"/></g>
        <path id="lm-flare" d="M0-12 3-3 10 0 3 3 0 12-3 3-10 0-3-3Z"/>
      </defs>
      <circle cx="441" cy="102" r="72" fill="#ffd178"/>
      <g fill="#fffcf0"><path d="M296 70q5-12 20-10c6-22 36-23 42 0q19-2 21 10Z"/><path d="M480 46q2-8 16-7c5-17 25-17 34 0q17-2 20 7Z"/></g>
      <path fill="#9ebdaf" d="m90 184 122-93 54 39 67-51 64 54 67-55 63 31 99-92 75 55v183H90Z"/>
      <path fill="#6c9f8a" d="m626 17-53 121-109-60-13 81-118-80-25 69-96-57-22 80 44 64h450V58Z"/>
      <path fill="#fffded" d="m569 70 57-53 42 33-36-11-15 13-8-5zM306 99l27-20 31 27-29-12-7 7-4-6z"/>
      <path fill="#407f69" d="M60 233Q235 82 384 150T665 99v160H60Z"/>
      <g fill="#24594e"><use href="#lm-pine" transform="translate(615 156)"/><use href="#lm-pine" transform="translate(641 147) scale(1.4)"/><use href="#lm-pine" transform="translate(236 190) scale(.85)"/></g>
      <path fill="#accb82" d="M40 253Q370 102 700 146v120Z"/>
      <path fill="#fff0bb" d="M503 142c155 12-183 19-103 50 65 25-69 31-151 59h185c90-33 23-49-5-61-54-23 242-37 91-48z"/>
      <path fill="#225246" d="M0 248Q228 122 362 248m92 0q110-64 203-60v65Z"/>
      <g fill="#174235"><use href="#lm-pine" transform="translate(205 206) scale(1.35)"/><use href="#lm-pine" transform="translate(160 211) scale(.95)"/><use href="#lm-pine" transform="translate(631 218) scale(1.1)"/></g>
      <path d="M517 143V71" stroke="#3c3c2f" stroke-width="5" stroke-linecap="round"/>
      <path fill="#f47529" d="M517 74q22-10 54 6l-13 10 9 15q-28-13-50-3Z"/>
      <g transform="translate(287 156) rotate(6)" stroke="#453b2e" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
        <path d="M13 48Q-22 66-47 39T-98 39Q-74 97-8 71Z" fill="#ee792f"/>
        <path d="M-98 39q19-16 39-7l-6 13 9-2-11 27Q-87 62-98 39Z" fill="#fff5d6"/>
        <path d="M-28 16q-12 16-4 45l9 16h16l-5-14h18l11 11h16q0-13-12-15L16 10Z" fill="#e7843e"/>
        <rect x="-47" y="12" width="29" height="43" rx="9" fill="#577c61"/>
        <path d="M-47 30h20v11h-20Z" fill="#f5c977"/>
        <path d="M-24 13q8 23 38 16l9-17Z" fill="#ffd268"/>
        <path d="M-35-30-41-76-10-53Q6-57 22-52L50-75 43-29l11 15Q16 30-40-6l9-7-12-2Z" fill="#f68c42"/>
        <path d="m-33-62 17 14-13 11Zm66 14 11-14-4 22Z" fill="#774432" stroke="none"/>
        <path d="M-40-6q18-21 53-2 20-22 41-6Q16 30-40-6Z" fill="#fff6db" stroke="none"/>
        <path d="M-5-23v4m37-6v4M9-11l5 4 5-5Z" stroke-width="5"/>
        <path d="M23 67q11-7 10 7H17Zm-41 4q12-7 12 6h-17Z" fill="#453b2e"/>
        <path d="m6 32 22 3 18-10 17 4-8 25-16-3-15 8-18-5Z" fill="#fff5d6"/>
        <path d="m28 35-4 24m22-34-7 26" stroke="#c5a668" stroke-width="2"/>
        <path d="M-4 36q24-3 16 11l-12 3" fill="#f68c42"/>
      </g>
      <g fill="#ffe491"><use href="#lm-flare" x="224" y="75"/><use href="#lm-flare" x="374" y="123"/><use href="#lm-flare" x="570" y="194"/></g>
    </svg>`;
  }

  function hero() {
    const learned = questions.filter(isLearned).length;
    const retries = questions.filter(isRetry).length;
    const lit = chapters.reduce((sum, group) => sum + group.methods.filter(method => method.learned).length, 0);
    let content;
    if (view === 'growth') {
      content = `<p>按你的自评记录，不计入考试成绩。</p><div class="lm-totals"><span>${icon('learned')}点亮 ${lit} 个方法</span><span>已学会 ${learned} 题</span></div>`;
    } else if (view === 'retry') {
      content = `<p>选过「先留着」的题会插上橙旗。<br>再试时学会了，就会收进「攻克的难题」。</p><strong>${icon('retry')}${retries} 道橙旗题</strong>`;
    } else if (!questions.length) {
      content = '<p>这里还没有开放的题目。<br>请老师在这个档案里标记已讲的方法，检查可练范围。</p><button class="lm-primary" data-lm="load">重新读取地图</button>';
    } else {
      const entry = last ?? first;
      content = `<p>${last ? '上一次' : '从这里开始'} · ${locationLabel(entry)}</p>
        <strong>${escape(entry.method.title)}</strong>
        <div class="lm-actions">${playButton(entry.id, last ? '继续挑战' : '开始挑战')}
        ${last ? `<span>${icon(last.status)}${statusNames[last.status]}${isLearned(last) ? ' · 可复习' : ''}</span>` : '<span>也可以在地图上自己挑题</span>'}</div>`;
    }
    return `<section class="lm-hero">${landscape()}<div class="lm-copy"><h1 tabindex="-1">${views[view]}</h1>${content}</div></section>`;
  }

  function directory() {
    return `<aside class="lm-directory" aria-label="选择册别和章节">
      <div class="lm-books">${Object.entries(books).map(([key, label]) => {
        const open = chapters.some(group => group.term === key && group.methods.length);
        return `<button data-lm="book" data-term="${key}" aria-pressed="${key === term}" title="${label}${open ? '' : ' · 未开放'}">${label}${open ? '<i></i>' : ''}</button>`;
      }).join('')}</div>
      <div class="lm-chapters">${chapters.filter(group => group.term === term).map(group => {
        const lit = group.methods.filter(method => method.learned).length;
        return `<button data-lm="chapter" data-chapter="${group.chapter}" aria-pressed="${group.chapter === chapter}">
          <span>第 ${group.chapter} 章</span><b>${escape(group.title)}</b>
          <small>${group.methods.length ? `${icon('learned')}点亮 ${lit} / ${group.methods.length}` : `${icon('lock')}${group.taught ? '暂无可练题目' : '未开放'}`}</small></button>`;
      }).join('')}</div></aside>`;
  }

  function choices(method) {
    return `<div class="lm-choices" tabindex="-1" role="group" aria-label="自己挑题">
      ${getPage(method.questions, questionPage, questionSize).map((question, index) =>
        `<button data-lm="play" data-id="${escape(question.id)}" class="lm-${question.status}">
        ${icon(question.status)}第 ${index + questionPage * questionSize + 1} 题<small>${isLearned(question) ? '已学会 · 复习' : statusNames[question.status]}</small></button>`).join('')}
      ${pager('questions', questionPage, method.questions.length, questionSize)}</div>`;
  }

  function step(method, position) {
    const { questions: items, learned, retry, index } = method;
    const complete = learned === items.length;
    const saved = items.find(question => question.id === map.lastId);
    const next = saved && !isLearned(saved) ? saved : items.find(question => !isLearned(question)) || saved || items[0];
    const opened = picker === index;
    const state = complete ? 'complete' : learned ? 'learned' : retry ? 'retry' : 'new';
    const label = complete ? '复习' : isRetry(next) ? '再来挑战' : saved || learned || retry ? '继续挑战' : '开始挑战';
    return `<li class="lm-step lm-${state}"><span class="lm-stop">${state === 'new' ? position + 1 : icon(state)}</span>
      <article><div class="lm-step-row"><div><h3>${escape(method.title)}</h3>
        <div class="lm-stats"><span>已学会 ${learned} / 可练 ${items.length}</span>
        ${learned ? `<span>${icon('learned')}${complete ? '全部学会' : '已点亮'}</span>` : ''}
        ${retry ? `<span>${icon('retry')}再来挑战 ${retry}</span>` : ''}
        ${saved ? '<span class="lm-saved">上一次</span>' : ''}</div></div>
        <div class="lm-actions"><button data-lm="pick" data-index="${index}" aria-expanded="${opened}">${opened ? '收起题目' : '自己挑题'}</button>
        ${playButton(next.id, label, 'lm-go')}</div></div>
        ${opened ? choices(method) : ''}</article></li>`;
  }

  function route() {
    const group = currentGroup();
    if (!group?.methods.length) return empty(group?.taught ? '暂无可练题目' : '未开放', group?.taught ? '这个章节没有开放的练习，可以看看其他章节。' : '这里还没讲到，讲过的方法会出现在地图上。');
    const methods = group.methods.filter(method => method.title.includes(query));
    return `<div class="lm-route-heading"><h2 tabindex="-1">${escape(group.title)}</h2>
      <form id="lm-search" role="search"><input type="search" name="method" aria-label="在本章查找方法" placeholder="在本章查找方法" value="${escape(query)}"><button>查找</button></form></div>
      <div class="lm-legend">${Object.entries(statusNames).map(([status, name]) => `<span>${icon(status)}${status === 'learned' ? '已点亮' : name}</span>`).join('')}</div>
      ${query ? `<button data-lm="clear">全部方法 ×</button>　找到 ${methods.length} 个方法` : ''}
      <ol class="lm-path">${getPage(methods, methodPage, methodSize).map((method, index) => step(method, methodPage * methodSize + index)).join('')}</ol>
      ${pager('methods', methodPage, methods.length, methodSize)}`;
  }

  function shelf() {
    const retry = view === 'retry';
    const trophies = questions.filter(question => question.breakthrough);
    const entries = retry ? questions.filter(isRetry) : collection === 'breakthrough' ? trophies : questions.filter(isLearned);
    const tabs = retry ? '' : `<div class="lm-tabs"><button data-lm="breakthrough" aria-pressed="${collection === 'breakthrough'}">${icon('learned')}攻克的难题 ${trophies.length}</button>
      <button data-lm="review" aria-pressed="${collection === 'review'}">复习已学会的题</button></div>`;
    if (!entries.length) return tabs + empty(retry ? '还没有橙旗题' : collection === 'review' ? '还没有学会的题目' : '这里收藏你的突破',
      retry ? '遇到想再试的题，选「先留着」就能在这里找到。' : collection === 'review' ? '选过「我学会了」的题，可以在这里复习。' : '橙旗题再试学会后，就可以来这里回看。', '<button data-lm="map" class="lm-primary">回到学习地图</button>');
    return `${tabs}<ul class="lm-shelf">${getPage(entries, collectionPage, collectionSize).map(entry =>
      `<li>${icon(retry ? 'retry' : 'learned')}<div><small>${locationLabel(entry)}</small><h3>${escape(entry.method.title)}</h3></div>
      ${playButton(entry.id, retry ? '再来挑战' : collection === 'review' ? '复习' : '回看', 'lm-go')}</li>`).join('')}</ul>
      ${pager('collection', collectionPage, entries.length, collectionSize)}`;
  }

  function render(focus) {
    document.title = `${views[view]} · Momo 数学`;
    drawNav();
    host.innerHTML = `<div class="lm-space">${hero()}${view === 'map'
      ? `<div class="lm-layout">${directory()}<section class="lm-route" tabindex="-1" aria-label="方法路径">${route()}</section></div>`
      : `<section class="lm-collection" tabindex="-1" aria-label="${views[view]}">${shelf()}</section>`}</div>`;
    const selected = host.querySelector('.lm-chapters [aria-pressed="true"]');
    if (selected) {
      const strip = selected.parentElement;
      strip.scrollLeft = selected.offsetLeft - strip.offsetLeft + (selected.offsetWidth - strip.clientWidth) / 2;
    }
    if (focus) {
      const target = host.querySelector(focus);
      target?.focus({ preventScroll: true });
      if (target && (target.getBoundingClientRect().top < 0 || target.getBoundingClientRect().top > window.innerHeight * .65)) {
        target.scrollIntoView({ block: 'start' });
      }
    }
  }

  function changePage(kind, page) {
    if (kind === 'methods') {
      methodPage = page;
      picker = null;
      render('.lm-route');
    } else if (kind === 'questions') {
      questionPage = page;
      render('.lm-choices');
    } else {
      collectionPage = page;
      render('.lm-collection');
    }
  }

  function handleClick(event) {
    const button = event.target.closest('button[data-lm]');
    if (!button || busy) return;
    const { lm, id, index, page } = button.dataset;
    if (lm in views || lm === 'play') return go(lm, id);
    if (lm === 'load') return load();
    if (lm === 'dismiss') { feedback.textContent = ''; return; }
    if (page != null) return changePage(lm, Number(page));
    if (lm === 'pick') {
      picker = picker === Number(index) ? null : Number(index);
      questionPage = pageOf(map.methods[index].questions.findIndex(question => question.id === map.lastId), questionSize);
      return render(`[data-index="${index}"]`);
    }
    if (lm === 'review' || lm === 'breakthrough') {
      collection = lm;
      collectionPage = 0;
      return render(`[data-lm="${lm}"]`);
    }
    if (lm === 'book') {
      term = button.dataset.term;
      chapter = defaultChapter(term);
    }
    if (lm === 'chapter') chapter = Number(button.dataset.chapter);
    query = '';
    picker = null;
    methodPage = 0;
    render(lm === 'book' ? '[data-lm="book"][aria-pressed="true"]' : '.lm-route');
  }

  document.addEventListener('DOMContentLoaded', () => {
    host = byId('learn-host');
    nav = byId('learn-nav');
    feedback = byId('learn-feedback');
    if (!access) {
      host.innerHTML = empty('打开自己的学习地图', '请从教学档案点击「进入学习地图」，或打开老师分享的完整学习链接。');
      return;
    }
    byId('manage').href = `/#manage=${encodeURIComponent(access.id)}`;
    byId('manage').textContent = '返回教学工作区';
    document.addEventListener('click', handleClick);
    host.addEventListener('change', event => {
      if (event.target.dataset.pageKind) changePage(event.target.dataset.pageKind, Number(event.target.value));
    });
    host.addEventListener('submit', event => {
      if (event.target.id !== 'lm-search') return;
      event.preventDefault();
      query = new FormData(event.target).get('method').trim();
      changePage('methods', 0);
    });
    load();
  });
})();
