const byId = id => document.getElementById(id);
const integrated = location.pathname.startsWith('/bank/');
const draftName = integrated ? '设置' : '草稿';
const scopeName = integrated ? '当前档案' : '本地草稿';
let apiBase = './api/', authorization;
const method = byId('method');
const filter = byId('filter');
const search = byId('search');
const list = byId('list');
const editor = byId('editor');
const selected = new Set();
const mobile = matchMedia('(max-width: 760px)');
let catalog, state, active, editing, toastTimer;
let results = [];
let saving = false;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, action, className) {
  const control = element('button', label, className);
  control.type = 'button';
  control.onclick = action;
  return control;
}

async function connect() {
  const notice = document.querySelector('.notice');
  if (!integrated) {
    notice.append(element('strong', '本地草稿'), ' · 不改原题，不影响线上');
    return;
  }
  document.body.classList.add('integrated');
  byId('management').hidden = false;
  const ids = new URLSearchParams(location.search).getAll('profile');
  const [id] = ids;
  if (ids.length !== 1 || !/^FLOW-[a-f0-9]{16}$/.test(id)) throw new Error('请从教学管理选择档案，再打开六册题库。');
  byId('return').href = '/#manage=' + id;
  const { loadEntries } = await import('/flow-common.js');
  const entries = loadEntries();
  const entry = Array.isArray(entries) && entries.find(item => item?.id === id && typeof item.key === 'string' && item.key);
  if (!entry) throw new Error('本机没有该档案的教师授权，请返回教学管理。');
  apiBase = '/api/flow/profiles/' + id + '/bank/';
  authorization = 'Bearer ' + entry.key;
  notice.append('当前档案 · ', element('strong', entry.name || id));
  byId('channel').setAttribute('aria-label', '渠道准入与设置');
  byId('edit').textContent = '修改设置';
  byId('journalTitle').textContent = '档案操作历史';
  byId('editor').querySelector('.dialog-bar span').textContent = '仅影响当前档案';
}

async function api(path, command, signal) {
  const headers = authorization ? { Authorization: authorization } : {};
  const response = await fetch(apiBase + path, command ? {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(command),
  } : { headers, signal });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

const term = byId('term');
const chapter = byId('chapter');
const route = byId('route');
const role = byId('role');
const channel = byId('channel');
const terms = new Map();
const chapters = new Map();
const methods = new Map();
const questions = new Map();
const pageSize = 40;
let pageStart = 0;
let detailRequest;
const keyOf = (term, id) => `${term}:${id}`;
const methodKey = (term, id) => id?.includes(':') ? id : keyOf(term, id);
const primary = question => methodKey(question.term, question.methodId);
const methodTerm = question => methods.get(primary(question))?.term || question.term;
const draftOf = question => state.items[question.id];
const yesNo = value => value == null ? '未填' : value ? '是' : '否';
const flag = value => value == null ? 'unknown' : value ? 'yes' : 'no';
const routeOf = key => flag(methods.get(key)?.defaultInRoute);
const crossOf = question => question.methodChapter == null || question.chapter == null
  ? 'unknown' : flag(methodTerm(question) !== question.term || Number(question.methodChapter) !== Number(question.chapter));
const channels = { family: '家庭', classroom: '课堂', paper: '出卷' };
const useRules = key => integrated && (key === 'paper' || key === 'classroom');
const choiceLabel = (key, enabled) => useRules(key) ? (enabled ? '沿用原规则' : '手动关闭') : (enabled ? '开启' : '关闭');
const permits = (question, key) => question.allowed?.[key] === true;
const roles = { practice: '练习', teach: '教学', diagnostic: '诊断', delayed: '延时复习', test: '测试' };
const statuses = { ready: '就绪', blocked: '阻止发布', deferred: '暂缓', disabled: '禁用', quarantined: '已隔离' };
const roleName = value => roles[value] || value || '角色未填';
const statusName = value => statuses[value] ? `${statuses[value]}（${value}）` : value || '未填';
const originalKeys = ['all', 'candidate', 'eligible', 'phase'];
const draftKeys = [...Object.keys(channels), 'review'];
const filters = {
  all: ['全部状态', () => true],
  candidate: ['候选题', question => question.candidate],
  eligible: ['通过校验', question => question.eligible],
  phase: ['当前阶段', question => question.phase],
  blocked: ['全部渠道禁止开启', question => !Object.keys(channels).some(key => permits(question, key))],
  failed: ['候选未通过', question => question.candidate && !question.eligible],
  excluded: ['非候选', question => !question.candidate],
  disabled: ['原题已禁用', question => question.enabled === false],
  unset: ['原始启用未填', question => question.enabled == null],
  phaseUnset: ['阶段启用未填', question => question.currentPhaseEnabled == null],
  phaseOff: ['阶段未启用', question => question.currentPhaseEnabled === false],
  verifiedUnset: ['核验未填', question => question.verified == null],
  duplicate: ['重复题', question => question.duplicateOf],
  quarantined: ['隔离题', question => question.quarantined],
  review: ['待复核', question => draftOf(question).review],
  note: ['有备注', question => draftOf(question).note],
};
const channelFilters = { all: ['全部渠道', () => true] };
for (const [key, label] of Object.entries(channels)) {
  channelFilters[key] = [label + (useRules(key) ? '按原规则' : '开启'), question => draftOf(question)[key]];
  channelFilters[`${key}Off`] = [label + choiceLabel(key, false), question => !draftOf(question)[key] && (!useRules(key) || permits(question, key))];
  channelFilters[`${key}Allowed`] = [`${label}可开启`, question => permits(question, key)];
  channelFilters[`${key}Blocked`] = [`${label}禁止开启`, question => !permits(question, key)];
}

function methodName(term, id) {
  const item = methods.get(methodKey(term, id));
  if (!item) return `${terms.get(term) || term} · ${id || '主方法未填'}（归属待核）`;
  return `${terms.get(item.term)} · ${item.id} ${item.title}`;
}

function chapterName(term, id) {
  if (id == null) return '待核';
  return `第 ${id} 章 ${chapters.get(keyOf(term, id)) || ''}`.trim();
}

function setOptions(select, entries) {
  const prior = select.value;
  select.replaceChildren(...entries.map(([value, label]) => new Option(label, value)));
  if (entries.some(([value]) => value === prior)) select.value = prior;
}

function buildScope() {
  const referenced = new Set();
  const referencedChapters = new Set();
  if (term.value) {
    for (const question of catalog.questions) {
      if (question.term !== term.value) continue;
      referenced.add(primary(question));
      referencedChapters.add(keyOf(methodTerm(question), question.methodChapter));
    }
  }
  const inTerm = item => !term.value || item.term === term.value;
  setOptions(chapter, [['', '全部主方法章'], ...catalog.chapters.filter(item => inTerm(item) || referencedChapters.has(keyOf(item.term, item.id))).map(item => [
    keyOf(item.term, item.id), `${terms.get(item.term)} · ${chapterName(item.term, item.id)}`,
  ])]);
  const options = catalog.methods.filter(item => (inTerm(item) || referenced.has(keyOf(item.term, item.id)))
    && (!chapter.value || chapter.value === keyOf(item.term, item.chapter))
    && (!route.value || routeOf(keyOf(item.term, item.id)) === route.value));
  setOptions(method, [['', `全部主方法（${options.length}）`], ...options.map(item => [
    keyOf(item.term, item.id), methodName(item.term, item.id),
  ])]);
}

function filtered(ignoreMethod = false) {
  const query = search.value.trim().toLowerCase();
  const diagram = byId('diagram').value;
  const cross = byId('cross').value;
  const statusMatch = filters[filter.value][1];
  const channelMatch = channelFilters[channel.value][1];
  return catalog.questions.filter(question => {
    if ((term.value && term.value !== question.term)
      || (chapter.value && chapter.value !== keyOf(methodTerm(question), question.methodChapter))
      || (!ignoreMethod && method.value && method.value !== primary(question))
      || (route.value && route.value !== routeOf(primary(question)))
      || (role.value && role.value !== question.role)
      || (diagram && diagram !== flag(question.hasDiagram))
      || (cross && cross !== crossOf(question))
      || !statusMatch(question) || !channelMatch(question)) return false;
    return !query || [question.id, question.prompt, question.source, draftOf(question).note,
      methodName(question.term, question.methodId), chapterName(question.term, question.chapter),
      ...question.methodIds.map(id => methodName(question.term, id)),
      ...question.requiredMethods.map(item => methodName(item.term, item.id)),
    ].join(' ').toLowerCase().includes(query);
  });
}

function metric(key) {
  return channels[key] ? channelFilters[key] : filters[key];
}

function metrics(container, title, keys) {
  byId(container).replaceChildren(element('strong', title), ...keys.map(key => {
    const [label, match] = metric(key);
    const select = channels[key] ? channel : filter;
    const control = button('', () => {
      select.value = select.value === key ? 'all' : key;
      render();
    });
    control.append(element('b', results.filter(match).length), key === 'all' ? '库存题' : label);
    control.setAttribute('aria-pressed', select.value === key);
    control.title = key === 'all' ? '清除状态筛选' : `在当前结果中统计，点击切换至「${label}」`;
    return control;
  }));
}

function pager(id, prev, next, total, start, go) {
  const pages = Math.ceil(total / pageSize);
  const index = Math.floor(start / pageSize);
  const select = byId(id);
  if (select.options.length !== pages) {
    select.replaceChildren(...Array.from({ length: pages }, (_, page) =>
      new Option(`第 ${page + 1} / ${pages} 页`, page)));
  }
  select.selectedIndex = index;
  select.disabled = pages < 2;
  select.onchange = () => go(select.selectedIndex * pageSize);
  byId(prev).disabled = index === 0;
  byId(next).disabled = index + 1 >= pages;
  byId(prev).onclick = () => go(start - pageSize);
  byId(next).onclick = () => go(start + pageSize);
  select.closest('nav').hidden = !pages;
}

function showMethods() {
  const body = byId('breakdown');
  const scope = filtered(true);
  const groups = new Map([...method.options].map(option => [option.value, []]));
  groups.set('', scope);
  for (const question of scope) {
    const key = primary(question);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(question);
  }
  const keys = [...groups.keys()].slice(1);
  function display(start) {
    pager('methodPage', 'methodPrev', 'methodNext', keys.length, start, display);
    body.replaceChildren();
    for (const key of ['', ...keys.slice(start, start + pageSize)]) {
      const items = groups.get(key);
      const row = body.insertRow();
      const item = methods.get(key);
      const label = item ? methodName(item.term, item.id) : key ? methodName(items[0].term, items[0].methodId) : '全部主方法';
      const cell = row.insertCell();
      if (key && !item) cell.textContent = label;
      else cell.append(button(label, () => {
        method.value = key;
        byId('overview').close();
        render();
      }, 'link'));
      for (const field of [...originalKeys, ...draftKeys]) {
        const cell = row.insertCell();
        cell.dataset.label = row.closest('table').tHead.rows[0].cells[cell.cellIndex].textContent;
        cell.textContent = items.filter(metric(field)[1]).length;
      }
    }
    body.closest('.table-wrap').scrollTop = 0;
  }
  display(Math.floor(Math.max(0, keys.indexOf(method.value)) / pageSize) * pageSize);
  byId('version').textContent = `原题版本 ${catalog.version} · ${draftName}版本 ${state.revision}`;
  byId('overview').showModal();
}

function updateSelection() {
  const count = selected.size;
  const size = Math.min(pageSize, results.length - pageStart);
  byId('count').textContent = size ? `${pageStart + 1}–${pageStart + size} / ${results.length} 题` : '0 题';
  byId('all').disabled = !results.length;
  byId('all').checked = count > 0 && count === size;
  byId('all').indeterminate = count > 0 && count < size;
  byId('batch').disabled = !count;
  byId('batch').textContent = count ? `批量修改 (${count})` : '批量修改';
}

function badge(text, color = '') {
  return element('span', text, `badge ${color}`);
}

function statusBadge(question) {
  if (question.enabled === false) return badge('已禁用', 'blocked');
  if (!question.eligible) return badge(question.candidate ? '未通过' : '非候选', 'blocked');
  return question.phase ? badge('当前阶段', 'phase') : badge('通过校验', 'ok');
}

function rowFor(question, index) {
  const draft = draftOf(question);
  const row = element('div', null, 'row');
  const checkbox = element('input');
  checkbox.type = 'checkbox';
  checkbox.setAttribute('aria-label', `选择 ${question.id}`);
  checkbox.onchange = () => {
    if (checkbox.checked) selected.add(question.id);
    else selected.delete(question.id);
    updateSelection();
  };
  const open = button('', () => {
    document.body.classList.add('reading');
    showQuestion(index);
    if (mobile.matches) byId('question').focus();
  }, 'open');
  const info = element('span', null, 'info');
  info.append(statusBadge(question), badge(roleName(question.role)), `${terms.get(question.term)} · ${question.methodId || '待核'}`);
  if (crossOf(question) === 'yes') info.append(badge(`跨章 · 源 ${question.chapter}`, 'review'));
  if (question.hasDiagram) info.append(badge('带图'));
  if (draft.review) info.append(badge('待复核', 'review'));
  const summary = element('span', null, 'summary');
  summary.append(element('span', question.id));
  for (const [key, label] of Object.entries(channels)) {
    const status = useRules(key) ? !permits(question, key) ? '禁开' : draft[key] ? '按原规则' : '手动关' : draft[key] ? '开' : '关';
    summary.append(element('span', label + status, draft[key] ? 'on' : ''));
  }
  open.append(info, element('span', question.prompt, 'excerpt'), summary);
  row.append(checkbox, open);
  return row;
}

function drawPage(index) {
  pageStart = Math.floor(index / pageSize) * pageSize;
  const rows = results.slice(pageStart, pageStart + pageSize);
  selected.clear();
  list.replaceChildren(...rows.map((question, offset) => rowFor(question, pageStart + offset)));
  list.scrollTop = 0;
  updateSelection();
  pager('page', 'pagePrev', 'pageNext', results.length, pageStart, next => showQuestion(next));
  if (!rows.length) list.append(element('p', '没有符合条件的题目，请调整筛选。', 'empty'));
}

function render(keepPosition = false) {
  const previous = results.indexOf(active);
  results = filtered();
  const selects = [...byId('options').querySelectorAll('select')];
  const labels = [];
  for (const select of selects) {
    select.classList.toggle('applied', select.selectedIndex > 0);
    if (select.selectedIndex > 0) labels.push(select.selectedOptions[0].text);
  }
  if (search.value.trim()) labels.push(`搜索「${search.value.trim()}」`);
  byId('applied').textContent = labels.join(' · ');
  metrics('original', '原题', originalKeys);
  metrics('draft', draftName, draftKeys);
  const current = results.indexOf(active);
  const index = !keepPosition ? 0 : current < 0 ? Math.max(0, Math.min(previous, results.length - 1)) : current;
  if (!keepPosition || current < 0) document.body.classList.remove('reading');
  drawPage(index);
  showQuestion(index);
}

function resetFilters() {
  for (const select of byId('options').querySelectorAll('select')) select.selectedIndex = 0;
  search.value = '';
  buildScope();
  render();
}

function originalStatus(question) {
  const section = element('section', null, 'status');
  section.append(element('h3', '原题状态 · 只读'));
  const facts = element('dl');
  const fields = {
    '候选题': yesNo(question.candidate), '发布校验': question.eligible ? '通过' : '未通过',
    '当前阶段': yesNo(question.phase), '发布状态': statusName(question.publicationStatus),
    '原始启用': yesNo(question.enabled), '原阶段启用': yesNo(question.currentPhaseEnabled),
    '已核验': yesNo(question.verified), '已隔离': yesNo(question.quarantined),
    '重复自': question.duplicateOf || '无',
  };
  for (const [label, value] of Object.entries(fields)) {
    const pair = element('div');
    pair.append(element('dt', label), element('dd', value));
    facts.append(pair);
  }
  section.append(facts);
  return section;
}

async function showQuestion(index) {
  detailRequest?.abort();
  active = results[index];
  const panel = byId('question');
  byId('position').textContent = `${active ? index + 1 : 0} / ${results.length}`;
  byId('prev').disabled = index <= 0;
  byId('next').disabled = index >= results.length - 1;
  byId('edit').disabled = true;
  if (!active) {
    panel.replaceChildren(element('p', '暂无题目', 'empty'));
    return;
  }
  if (index < pageStart || index >= pageStart + pageSize) drawPage(index);
  list.querySelector('[aria-current]')?.removeAttribute('aria-current');
  const row = list.children[index - pageStart];
  row.querySelector('button').setAttribute('aria-current', 'true');
  if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
  else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  }
  panel.replaceChildren(element('p', `正在读取 ${active.id}…`, 'empty'));
  detailRequest = new AbortController();
  const { signal } = detailRequest;
  try {
    const detail = await api(`question?id=${encodeURIComponent(active.id)}`, null, signal);
    if (signal.aborted) return;
    if (detail.id !== active.id) throw new Error('题号不一致，请刷新页面');
    displayQuestion(detail);
    byId('edit').disabled = false;
  } catch (error) {
    if (signal.aborted) return;
    panel.replaceChildren(element('p', `无法读取题目 ${active.id}。${error.message}`, 'warning'),
      button('重试', () => showQuestion(index), 'link'));
  }
}

function displayQuestion(question) {
  const panel = byId('question');
  const draft = draftOf(question);
  const tags = element('div', null, 'info');
  const routeLabel = { yes: '路线方法', no: '非路线方法', unknown: '归属待核' }[routeOf(primary(question))];
  tags.append(statusBadge(question), badge(roleName(question.role)), badge(routeLabel),
    badge(`难度 ${question.level ?? '未填'}`), question.id);
  const summary = element('div', null, 'draft-summary');
  summary.append(element('strong', scopeName));
  const blocked = [];
  for (const [key, label] of Object.entries(channels)) {
    const allowed = permits(question, key);
    if (!allowed) blocked.push(label);
    const status = !allowed ? '禁开' : choiceLabel(key, draft[key]);
    summary.append(badge(label + ' · ' + status, draft[key] ? 'ok' : ''));
  }
  summary.append(draft.review ? badge('待复核', 'review') : '未标记复核');
  if (draft.note) summary.append(element('p', `备注：${draft.note}`));
  const chapters = element('p', `主方法章：${terms.get(methodTerm(question))} ${chapterName(methodTerm(question), question.methodChapter)}　题源章：${terms.get(question.term)} ${chapterName(question.term, question.chapter)} `, 'muted');
  if (crossOf(question) === 'yes') chapters.append(badge('跨章', 'review'));
  panel.replaceChildren(tags, element('h2', methodName(question.term, question.methodId)), chapters,
    element('p', `来源：${question.source}`, 'muted'), summary);
  if (blocked.length) {
    const limit = question.eligible ? `${roleName(question.role)}题未获对应渠道准入` : '未通过基础校验';
    panel.append(element('p', `${blocked.join('、')}禁止开启 · ${limit}`, 'warning'));
  }
  if (question.reasons.length) panel.append(element('p', `原题判定：${question.reasons.join('；')}`, 'muted'));
  panel.append(element('h3', '原题'), element('p', question.prompt || '题面缺失', 'prompt'));
  if (question.diagram?.startsWith('data:image/')) {
    const diagram = element('img');
    diagram.alt = `${question.id} 题图`;
    diagram.src = question.diagram;
    panel.append(diagram);
  } else if (question.hasDiagram) panel.append(element('p', '题图不可用', 'warning'));
  panel.append(element('h3', '答案'), element('p', question.answer || '暂无答案'), element('h3', '解析'));
  const steps = element('ol');
  for (const step of question.steps) steps.append(element('li', step));
  const related = question.methodIds.map(id => methodName(question.term, id));
  const required = question.requiredMethods.map(item => methodName(item.term, item.id));
  panel.append(question.steps.length ? steps : '暂无解析', originalStatus(question),
    element('p', `关联方法：${related.join('、') || '无'}`, 'muted'),
    element('p', `前置方法：${required.join('、') || '无'}`, 'muted'));
  panel.scrollTop = 0;
}

function idList(ids) {
  const details = element('details');
  details.append(element('summary', `查看 ${ids.length} 道题的题号`), element('p', ids.join('、'), 'muted'));
  return details;
}

function showHistory() {
  const entries = byId('entries');
  const latest = state.history.find(entry => entry.undoable);
  entries.replaceChildren();
  if (!state.history.length) entries.append(element('p', '还没有操作记录。', 'empty'));
  for (const entry of state.history) {
    const record = element('section', null, 'record');
    record.append(element('strong', `版本 ${entry.revision} · ${new Date(entry.at).toLocaleString('zh-CN')}`),
      element('p', entry.reason), idList(entry.ids));
    if (entry === latest) record.append(button('撤销此批次', () => {
      byId('journal').close();
      openEditor(entry.ids, entry);
    }));
    entries.append(record);
  }
  byId('journal').showModal();
}

function draftControls(ids, blocked) {
  const multiple = ids.length > 1;
  const fields = byId('fields');
  const flags = element('div', null, 'flags');
  for (const key of draftKeys) {
    const label = element('label', channels[key] || '待复核', 'field');
    const control = element('select');
    control.id = key;
    if (multiple) control.add(new Option('保持原值', ''));
    control.add(new Option(key === 'review' ? '标记' : choiceLabel(key, true), 'true'));
    control.add(new Option(key === 'review' ? '取消标记' : choiceLabel(key, false), 'false'));
    if (!multiple) control.value = String(state.items[ids[0]][key]);
    if (blocked[key]) {
      control.querySelector('[value="true"]').disabled = true;
      control.disabled = blocked[key] === ids.length && ids.every(id => !state.items[id][key]);
    }
    label.append(control);
    flags.append(label);
  }
  const note = element('textarea');
  note.id = 'note';
  note.rows = 2;
  note.setAttribute('aria-label', '备注');
  const label = element('label', null, 'field');
  if (multiple) {
    const toggle = element('input');
    toggle.type = 'checkbox';
    toggle.oninput = () => { note.disabled = !toggle.checked; };
    label.append(toggle, '统一覆盖备注（留空会清除）');
    note.disabled = true;
  } else {
    label.htmlFor = 'note';
    label.textContent = '备注';
    note.value = state.items[ids[0]].note;
  }
  fields.append(flags, label, note);
}

function openEditor(ids, undo = null) {
  const targets = byId('targets');
  const blocked = {};
  for (const key of Object.keys(channels)) {
    blocked[key] = ids.filter(id => !permits(questions.get(id), key)).length;
  }
  editing = { ids, undo, blocked, revision: state.revision };
  byId('fields').replaceChildren();
  byId('reason').value = '';
  byId('error').textContent = '';
  byId('editTitle').textContent = undo ? '撤销' + draftName + '操作' : ids.length === 1 ? '修改' + draftName : `批量修改 ${ids.length} 题`;
  byId('save').textContent = undo ? '确认撤销' : '保存' + draftName;
  targets.replaceChildren(ids.length === 1 ? ids[0] : idList(ids));
  if (undo) {
    targets.prepend(element('p', `版本 ${undo.revision} · ${undo.reason}`));
    byId('restriction').textContent = '';
  } else {
    draftControls(ids, blocked);
    const limits = Object.keys(channels).filter(key => blocked[key]).map(key => `${channels[key]} ${blocked[key]} 题`);
    byId('restriction').textContent = limits.length
      ? ids.length === 1 ? `本题禁止开启${Object.keys(channels).filter(key => blocked[key]).map(key => channels[key]).join('、')}。`
        : `禁止开启：${limits.join('、')}。请按对应渠道的“可开启”筛选后再批量开启。`
      : '开启前请另行确认教学进度。';
  }
  preview();
  editor.showModal();
  editor.querySelector('.dialog-body').scrollTop = 0;
}

function preview() {
  const { ids, undo, blocked, revision } = editing;
  const reason = byId('reason').value.trim();
  const output = byId('preview');
  const save = byId('save');
  save.disabled = saving || !reason || editing.stale;
  if (undo) {
    const methods = new Set(ids.map(id => primary(questions.get(id))));
    output.textContent = `将 ${ids.length} 道题的${draftName}恢复至该批次修改前的状态。涉及方法 ${[...methods].join('、')}。`;
    return { revision, undo: true, reason };
  }
  const patch = {};
  for (const key of draftKeys) {
    const control = byId(key);
    if (!control.disabled && control.value) patch[key] = control.value === 'true';
  }
  if (!byId('note').disabled) patch.note = byId('note').value;
  const affected = new Set();
  const changes = [];
  for (const [key, value] of Object.entries(patch)) {
    const changed = ids.filter(id => state.items[id][key] !== value);
    if (!changed.length) {
      delete patch[key];
      continue;
    }
    changed.forEach(id => affected.add(id));
    if (key === 'note') changes.push(`${value ? '更新' : '清除'}备注 ${changed.length} 题`);
    else {
      const before = ids.filter(id => state.items[id][key]).length;
      changes.push(`${metric(key)[0]} ${before} → ${value ? ids.length : 0}`);
    }
  }
  output.textContent = affected.size
    ? `所选 ${ids.length} 题中变更 ${affected.size} 题。${changes.join('，')}。`
    : '未修改任何字段。';
  if (!affected.size || Object.keys(channels).some(key => blocked[key] && patch[key])) save.disabled = true;
  return { revision, ids: [...affected], patch, reason };
}

async function submit(event) {
  event.preventDefault();
  const command = preview();
  if (byId('save').disabled) return;
  saving = true;
  byId('save').disabled = true;
  byId('cancel').disabled = true;
  byId('error').textContent = '';
  byId('change').querySelector('.dialog-body').inert = true;
  try {
    state = await api('state', command);
  } catch (error) {
    editing.stale = error.status === 409;
    byId('error').textContent = error.status ? error.message : '未收到保存结果，请刷新页面核对。';
    byId('error').scrollIntoView({ block: 'nearest' });
    return;
  } finally {
    saving = false;
    byId('cancel').disabled = false;
    byId('change').querySelector('.dialog-body').inert = false;
    preview();
  }
  editor.close();
  render(true);
  clearTimeout(toastTimer);
  byId('toast').textContent = (command.undo ? '已撤销' : '已保存') + (integrated
    ? ' · 当前档案已生效' : ` · 本地草稿版本 ${state.revision} · 未发布`);
  toastTimer = setTimeout(() => { byId('toast').textContent = ''; }, 3200);
}

function bind() {
  for (const item of catalog.terms) terms.set(item.id, item.title);
  for (const item of catalog.chapters) chapters.set(keyOf(item.term, item.id), item.title);
  for (const item of catalog.methods) methods.set(keyOf(item.term, item.id), item);
  for (const item of catalog.questions) {
    if (questions.has(item.id)) throw new Error(`题号重复：${item.id}`);
    questions.set(item.id, item);
    if (!draftOf(item)) throw new Error(`题目缺少草稿：${item.id}`);
  }
  byId('inventory').textContent = `${terms.size} 册 · ${chapters.size} 章 · ${methods.size} 方法`;
  setOptions(term, [['', '全册 · 题源'], ...terms]);
  setOptions(route, [['', '路线不限'], ['yes', '路线方法'], ['no', '非路线方法'], ['unknown', '归属待核']]);
  setOptions(byId('diagram'), [['', '题图不限'], ['yes', '带图'], ['no', '无图']]);
  setOptions(byId('cross'), [['', '跨章不限'], ['yes', '跨章题'], ['no', '同章题'], ['unknown', '归属待核']]);
  const roleValues = new Set(catalog.questions.map(item => item.role));
  setOptions(role, [['', '全部角色'], ...Array.from(roleValues, value => [value, roleName(value)])]);
  const publications = new Set(catalog.questions.map(item => item.publicationStatus));
  for (const value of publications) {
    filters[`publication:${value}`] = [`发布状态 · ${statusName(value)}`, question => question.publicationStatus === value];
  }
  for (const [key, [label]] of Object.entries(filters)) filter.add(new Option(label, key));
  for (const [key, [label]] of Object.entries(channelFilters)) channel.add(new Option(label, key));
  buildScope();
  byId('options').onchange = event => {
    if (event.target === search) return;
    if (event.target === term) {
      chapter.value = '';
      method.value = '';
    }
    if ([term, chapter, route].includes(event.target)) buildScope();
    render();
  };
  search.oninput = () => render();
  const expand = byId('expand');
  expand.onclick = () => {
    const visible = expand.getAttribute('aria-expanded') !== 'true';
    expand.setAttribute('aria-expanded', visible);
    expand.textContent = visible ? '收起' : '筛选';
  };
  byId('methods').disabled = false;
  byId('reset').onclick = resetFilters;
  byId('methods').onclick = showMethods;
  byId('history').onclick = showHistory;
  byId('history').disabled = false;
  byId('all').onchange = event => {
    selected.clear();
    const checked = event.target.checked;
    for (const checkbox of list.querySelectorAll('input')) checkbox.checked = checked;
    if (checked) results.slice(pageStart, pageStart + pageSize).forEach(question => selected.add(question.id));
    updateSelection();
  };
  byId('prev').onclick = () => showQuestion(results.indexOf(active) - 1);
  byId('next').onclick = () => showQuestion(results.indexOf(active) + 1);
  byId('back').onclick = () => {
    document.body.classList.remove('reading');
    list.querySelector('[aria-current]')?.focus();
  };
  byId('edit').onclick = () => openEditor([active.id]);
  byId('batch').onclick = () => openEditor([...selected]);
  byId('change').oninput = preview;
  byId('change').onsubmit = submit;
  editor.oncancel = event => { if (saving) event.preventDefault(); };
  for (const close of document.querySelectorAll('[data-close]')) close.onclick = () => close.closest('dialog').close();
}

try {
  await connect();
  [catalog, state] = await Promise.all([api('catalog'), api('state')]);
  bind();
  document.querySelector('main').hidden = false;
  byId('loading').hidden = true;
  render();
} catch (error) {
  document.querySelector('main').hidden = true;
  byId('loading').hidden = false;
  byId('loading').replaceChildren(integrated ? '读取失败。' : '读取失败，请检查本地服务。', error.message, button('重新加载', () => location.reload()));
}
