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
  const views = { map: '学习地图', retry: '再次探索', growth: '我的成长' };
  const escape = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const byId = id => document.getElementById(id);
  let host, nav, feedback, map, unmountGame;
  let view = 'map', busy = false;

  function indexMap(data) {
    map = data;
    byId('learner-name').textContent = map.name;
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
    const game = host.querySelector('.lm-game-host');
    if (game) game.inert = value;
    if (value || !feedback.childElementCount) feedback.textContent = text;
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
      return result;
    } catch (error) {
      showError(error);
      throw error;
    } finally {
      setBusy(false);
    }
  }

  async function go(destination, id) {
    if (busy) return;
    if (destination === 'play') {
      setBusy(true, '正在准备练习…');
      try {
        const { renderPlay } = await import('/learn-play.js');
        setBusy(false);
        const { question } = await act('open', id);
        closeGame();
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
    view = destination;
    render(id);
  }

  async function load() {
    if (busy) return;
    setBusy(true, '正在读取存档…');
    try {
      const fresh = await request();
      // A fresh snapshot may remove questions from the mounted game.
      closeGame();
      indexMap(fresh);
      view = 'map';
      render();
    } catch (error) {
      closeGame();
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
  };
  function icon(name) {
    return `<svg class="lm-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
  }

  function drawNav() {
    nav.hidden = view === 'play';
    if (!nav.childElementCount) {
      nav.innerHTML = Object.entries(views).map(([key, title]) =>
        `<button data-lm="${key}">${icon(key)}${title}</button>`).join('');
    }
    for (const button of nav.children) {
      if (button.dataset.lm === view) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
  }

  function empty(title, detail, action = '') {
    return `<section class="lm-empty"><h2>${escape(title)}</h2><p>${escape(detail)}</p>${action}</section>`;
  }

  function closeGame() {
    unmountGame?.();
    unmountGame = null;
    document.body.classList.remove('lm-playing-map');
  }

  async function showGame(selectedLevel) {
    document.body.classList.add('lm-playing-map');
    host.innerHTML = `<div class="lm-game-host" role="region" aria-label="学习地图" tabindex="-1">
      <p role="status" class="lm-loading">正在打开学习地图…</p></div>`;
    const container = host.querySelector('.lm-game-host');
    function onFallback() {
      if (!container.isConnected) return;
      closeGame();
      host.innerHTML = empty('学习地图没有打开', '请检查网络后重新读取。', '<button class="lm-primary" data-lm="load">重新读取</button>');
    }
    try {
      const [{ mountGame }, { gameLevels }] = await Promise.all([import('/game/map.js'), import('/game/levels.js')]);
      if (!container.isConnected) return;
      const data = gameLevels(map);
      if (selectedLevel && data.levels.some(level => level.id === selectedLevel)) data.focusId = selectedLevel;
      const cleanup = mountGame(container, {
        ...data,
        view,
        onPlay: id => go('play', id),
        onView: next => go(next),
        onFallback
      });
      if (container.isConnected) unmountGame = cleanup;
      else cleanup?.();
    } catch (error) {
      console.warn('学习地图加载失败', error);
      onFallback();
    }
  }

  function render(selectedLevel) {
    document.title = `${views[view]} · Momo 数学`;
    drawNav();
    if (unmountGame) {
      // Only change the side pane. Preserve the scene, camera and search.
      unmountGame.setView(view);
      if (document.activeElement?.closest('[hidden]')) nav.querySelector('[aria-current]')?.focus();
      return;
    }
    showGame(selectedLevel);
    window.scrollTo(0, 0);
    host.querySelector('.lm-game-host')?.focus({ preventScroll: true });
  }

  function handleClick(event) {
    const button = event.target.closest('button[data-lm]');
    if (!button || busy) return;
    const { lm } = button.dataset;
    if (Object.hasOwn(views, lm)) return go(lm);
    if (lm === 'load') return load();
    if (lm === 'dismiss') feedback.textContent = '';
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
    load();
  });
})();
