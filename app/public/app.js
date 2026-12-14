const $ = (s, root = document) => root.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const icons = {
  arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>', back:'<path d="M19 12H5m6-6-6 6 6 6"/>',
  book:'<path d="M12 6c-3-3-7-3-10-2v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-3-1-7-1-10 2Zm0 0v15"/>',
  chat:'<path d="M20 11a8 8 0 0 1-8 8H8l-5 3 1-6a8 8 0 1 1 16-5Z"/><path d="M8 10h8m-8 4h5"/>',
  idea:'<path d="M9 18h6m-5 3h4M8 14a6 6 0 1 1 8 0l-1 2H9Z"/>',
  expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  share:'<path d="M12 16V3m-4 4 4-4 4 4M5 12v8h14v-8"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.book}</svg>`;
const brand = `<div class="brand"><div class="brandmark">m.</div><span>Momo 数学<small>THINK TOGETHER</small></span></div>`;
const chapterName = id => catalog.chapters.find(c=>c.id===id)?.title || '';
let selectedCurriculum = ['/upper6.html','/legacy-upper6.html'].includes(location.pathname) ? '6a' : '6b';
const isUpper = () => room?.curriculumId === '6a';
const methodDrafts = new Map();
const feelingNames = {'need-help':'还需要一起想','with-hint':'提示后能继续','independent':'我能独立解释'};
const priorSupport = r => (r.support.roomHadConcept ? ' · 本题此前展示过概念' : '') + ((r.support.roomMaxSteps > r.support.steps || (r.support.roomHadHint && !r.support.hint)) ? ' · 本题此前已在课堂展示提示或解法' : '');
const progressNames = {discussed:'已共同讲解',revisit:'留待再练',independent:'已观察到独立完成'};
let catalog, room = null, auth = null, activeTab = 'teacher', focusMode = false, mobileRoute = false;
let filter = 'all', search = '', openGroup = '01', online = true, busy = false, polling = false;
const drafts = new Map(), boardDrafts = new Map(); let noteDraft; let sessionGeneration = 0;
const storageKey = 'momo-classrooms-v1';
const getSaved = () => { try { return JSON.parse(localStorage.getItem(storageKey) || '[]'); } catch { return []; } };
function remember(entry) { try { localStorage.setItem(storageKey, JSON.stringify([entry, ...getSaved().filter(r => r.code !== entry.code || r.role !== entry.role)].slice(0,15))); } catch { toast('当前浏览器无法保存入口，请保持此页面打开。'); } }
function toast(text) { $('#toast').textContent = text; $('#toast').classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => $('#toast').classList.remove('show'), 3800); }
async function api(route, method = 'GET', body) {
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`/api${route}`, { method, signal:controller.signal, headers:{ 'Content-Type':'application/json', ...(auth?.key ? {Authorization:`Bearer ${auth.key}`} : {}) }, ...(body !== undefined ? {body:JSON.stringify(body)} : {}) });
    const data = await res.json(); if (!res.ok) { const err = Error(data.error || '请求失败'); err.status = res.status; throw err; } return data;
  } catch (error) { if (error.name === 'AbortError' || error instanceof TypeError) throw Error('连接暂时中断，请确认网络后重试。内容仍保留在页面中。'); throw error; }
  finally { clearTimeout(timeout); }
}
const sourceName = q => `${q.source.book === 'normal' ? '普通版' : '增强版'} · 第 ${q.source.page} 页 · 第 ${q.source.number} 题`;
const qById = id => catalog.questions.find(q => q.id === id);
const groupFor = id => catalog.groups.find(g => g.id === id);
const time = date => new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit'}).format(new Date(date));
function showWelcome(joinCode = '', selectLearner = true) {
  sessionGeneration++; room = null; focusMode = false; document.body.classList.remove('focused');
  if (joinCode && selectLearner) activeTab = 'learner';
  const saved = getSaved().filter(x=>(x.curriculumId||'6b')===selectedCurriculum).slice(0,3);
  const upper = selectedCurriculum==='6a';
  $('#app').innerHTML = `<div class="welcome"><header class="welcome-header">${brand}<div class="micro"><span class="dot"></span>${upper?'六年级上 · 按具体方法教学':'六年级下 · 一课一练双版本'}</div></header>
    <div class="hero"><section><div class="eyebrow">A LITTLE THINKING, A LITTLE PROGRESS</div><h1>一起读懂题目，<br>把数学<em>讲明白。</em></h1><p class="intro">从“我听懂了”，走到“我会解释”。<br>沿着熟悉的知识，一题一题地思考、交流，再独立试一试。</p>
      <p class="spaced"><a class="btn secondary" href="${upper?'/':'/upper6.html'}">${upper?'六下共享课堂':'六上共享课堂'} ${icon('arrow')}</a>${upper?'<a class="text-btn" href="/upper6-workbench.html">原备课工作台与本地记录</a>':''}</p>
      <div class="hero-path">${upper?'<span class="path-step"><b>04</b>线段与角</span><span>→</span><span class="path-step"><b>01</b>诊断补讲</span><span>→</span><span class="path-step"><b>02·03</b>代数与方程</span>':'<span class="path-step"><b>05</b>比与比例</span><span>→</span><span class="path-step"><b>07</b>可能性与统计</span><span>→</span><span class="path-step"><b>06</b>圆与扇形</span>'}</div>
      <div class="hero-art" aria-hidden="true"><div class="art-circle"></div><div class="art-line"></div><div class="art-bars"><i></i><i></i><i></i></div><span class="micro">每一步，都说说为什么。</span></div></section>
    <section class="entry-card"><div class="entry-tabs" role="tablist"><button data-action="entry-tab" data-value="teacher" class="${activeTab==='teacher'?'active':''}" role="tab" aria-selected="${activeTab==='teacher'}">我要讲题</button><button data-action="entry-tab" data-value="learner" class="${activeTab==='learner'?'active':''}" role="tab" aria-selected="${activeTab==='learner'}">我是学习者</button></div>
    ${activeTab==='teacher' ? `<h2>准备好，一起开始。</h2><p class="micro">创建一个课堂，邀请学习者加入，也可以同屏讲题。</p><form id="create-form"><label class="label" for="curriculum-select">教学内容</label><select id="curriculum-select"><option value="6b" ${upper?'':'selected'}>六下 · 5→7→6</option><option value="6a" ${upper?'selected':''}>六上 · 4→1→2→3</option></select><label class="label" for="class-title">给课堂起个名字</label><input id="class-title" name="title" maxlength="40" value="我们的数学课堂" autocomplete="off"><button class="btn primary" type="submit">创建课堂 ${icon('arrow')}</button></form>` : `<h2>带上想法，加入课堂。</h2><p class="micro">输入教师分享的课堂码，跟着题目一起思考。</p><form id="join-form"><label class="label" for="join-code">课堂码</label><input id="join-code" name="code" value="${esc(joinCode)}" placeholder="例如 ABC234" maxlength="6" required autocomplete="off" autocapitalize="characters"><label class="label" for="learner-name">课堂称呼</label><input id="learner-name" name="name" placeholder="用一个你喜欢的名字" maxlength="24" required autocomplete="nickname"><button class="btn primary" type="submit">加入课堂 ${icon('arrow')}</button></form>`}
    ${saved.length ? `<div class="recent"><small>继续最近的课堂</small>${saved.map(s=>`<button data-action="resume" data-code="${s.code}" data-role="${s.role}"><span>${esc(s.title)} · ${s.role==='teacher'?'教师':'学习者'}</span><span>↗</span></button>`).join('')}</div>` : ''}</section></div>
    <div class="welcome-bottom"><div class="welcome-feature"><span class="number">01</span><div><h3>顺着理解，一步步讲</h3><p>${upper?'36个具体方法；先教后练，按作答调整。':'12组知识路线，两版习题按解法递进。'}</p></div></div><div class="welcome-feature"><span class="number">02</span><div><h3>先想一想，再看下一步</h3><p>提示与解法逐步展开，留出思考的空间。</p></div></div><div class="welcome-feature"><span class="number">03</span><div><h3>让每次反馈都有用</h3><p>保留思路与理解记录，一起决定下一题。</p></div></div></div></div>`;
}
function sidebar() {
  const q = room.question;
  let nav = '';
  for (const chapter of catalog.chapterOrder) {
    const gs = catalog.groups.filter(g => g.chapter === chapter);
    nav += `<div class="chapter-label">第 ${chapter} 章 · ${chapterName(chapter)}</div>`;
    for (const g of gs) {
      const list = catalog.questions.filter(item => item.groupId === g.id && (filter === 'all' || item.role === filter) && (!search || `${item.title} ${g.title} ${item.source.page}`.includes(search)));
      if ((search || filter !== 'all') && !list.length) continue;
      nav += `<button class="group-btn ${q.groupId===g.id?'active':''}" data-action="group" data-id="${g.id}"><span class="group-no">${g.id}</span>${g.title}<span class="chev">${openGroup===g.id?'−':'+'}</span></button>`;
      if (openGroup === g.id || search) nav += `<div class="question-nav">${list.map(item=>`<button data-action="question" data-id="${item.id}" class="${item.id===q.id?'active':''}"><span class="nav-dot ${room.progress[item.id]?'done':''}"></span><span>${esc(item.title)}${item.role==='practice'?' · 练习':item.role==='diagnostic'?' · 初检':''}</span></button>`).join('')}</div>`;
    }
  }
  return `<aside class="sidebar ${mobileRoute?'open':''}"><div class="sidebar-top"><h2>我们的讲题路线</h2><p class="route-summary"><b>${Object.keys(room.progress).length}</b> / ${catalog.questions.length} 题已有课堂记录</p><input id="search" class="search" placeholder="找知识点或题目…" aria-label="搜索题目" value="${esc(search)}"><div class="filter-tabs"><button data-action="filter" data-value="all" class="${filter==='all'?'active':''}">全部</button><button data-action="filter" data-value="teach" class="${filter==='teach'?'active':''}">一起讲</button><button data-action="filter" data-value="practice" class="${filter==='practice'?'active':''}">独立练</button></div></div>${nav}<div class="sidebar-foot">${esc(catalog.subtitle)}<br>按解法递进，按理解调整。</div></aside>`;
}
function figure(name) {
  const common = 'fill="none" stroke="#64816c" stroke-width="2"';
  const svg = body => `<div class="figure"><svg viewBox="0 0 280 180" role="img" aria-label="题目示意图">${body}</svg></div>`;
  if(name==='spinner')return svg('<circle cx="140" cy="90" r="75" fill="#eee2ac"/><path d="M140 90V15A75 75 0 0 1 140 165Z" fill="#e5b7ad"/><path d="M140 90V165A75 75 0 0 1 75 52.5Z" fill="#c7d9e5"/><path d="M140 15V165M75 52.5l130 75M75 127.5l130-75" stroke="#fffefa" stroke-width="2"/><text x="163" y="75" fill="#925145" font-size="12">红</text><text x="177" y="100" fill="#925145" font-size="12">红</text><text x="158" y="137" fill="#925145" font-size="12">红</text><text x="106" y="137" fill="#486b81" font-size="12">蓝</text><text x="91" y="94" fill="#486b81" font-size="12">蓝</text><text x="107" y="55" fill="#8e7632" font-size="12">黄</text>');
  if(name==='semicut')return svg(`<path d="M30 140A110 110 0 0 1 250 140H177A37 37 0 0 0 103 140Z" fill="#dce8d7" stroke="#64816c" stroke-width="2"/><path d="M30 156h220" stroke="#a4ac9e"/><text x="117" y="173" font-size="12" fill="#687a62">15 cm</text>`);
  if(name==='ringcut')return svg(`<path d="M216 90A76 76 0 1 1 194 36L167 63A38 38 0 1 0 178 90Z" fill="#dce8d7" stroke="#64816c" stroke-width="2"/><path d="M140 90h76M140 90l54-54" stroke="#b4bba8" stroke-dasharray="4 4"/><text x="80" y="95" font-size="12" fill="#486b51">r＝5</text><text x="115" y="174" font-size="12" fill="#486b51">R＝10</text>`);
  if(name==='ringarea')return svg('<path d="M140 90l65.8 38A76 76 0 1 0 74.2 128Z" fill="#dce8d7" stroke="#64816c" stroke-width="2"/><path d="M172.9 109A38 38 0 1 0 107.1 109" fill="#fffefa" stroke="#64816c" stroke-width="2"/><path d="M140 90l65.8 38M140 90l-65.8 38" stroke="#64816c"/><text x="126" y="127" font-size="11" fill="#687a62">120°</text>');
  if(name==='squaresectors')return svg(`<rect x="70" y="20" width="140" height="140" fill="#dce8d7" stroke="#64816c" stroke-width="2"/><path d="M70 20L169 119A140 140 0 0 1 70 160ZM210 160L111 61A140 140 0 0 1 210 20Z" fill="#fffefa" stroke="#64816c" stroke-width="1.5"/><path d="M70 20L210 160" ${common}/><text x="216" y="95" fill="#687a62" font-size="12">6 dm</text>`);
  return '';
}
function mainPanel() {
  const q = room.question, group = groupFor(q.groupId), teacher = room.role === 'teacher';
  const teacherLabels = teacher && (!isUpper() || !focusMode);
  const index = catalog.questions.findIndex(x => x.id === q.id);
  const board = boardDrafts.has(q.id) ? boardDrafts.get(q.id) : room.board;
  return `<main class="main">${teacher?`<button class="mobile-route" data-action="route">${icon('menu')} 选择题目 · ${q.groupId} / ${catalog.groups.length}</button>`:''}
    <div class="breadcrumb"><span>${esc(catalog.title)}</span><span>/</span><span>第 ${group.chapter} 章</span>${teacherLabels?`<span>/</span><span>${esc(group.summary)}</span>`:''}</div>
    <div class="lesson-header"><div><h1>${teacherLabels||!isUpper()?esc(group.title):room.mode==='practice'?'独立练习':'一起看这道题'}</h1>${teacherLabels?`<p class="lesson-sub">${esc(group.method)}</p>`:''}</div>${teacher?`<div class="mode-control"><button data-action="mode" data-value="teach" class="${room.mode==='teach'?'active':''}">一起讲题</button><button data-action="mode" data-value="practice" class="${room.mode==='practice'?'active':''}">独立练习</button></div>`:`<span class="pill ${room.mode==='practice'?'gold':''}">${room.mode==='practice'?'现在，自己试一试':'正在一起讲题'}</span>`}</div>
    ${isUpper()?`<section class="concept-card">${teacher?`<div class="flex spread"><b>先讲清楚这个概念</b><button class="btn secondary" data-action="concept">${room.concept?'收起概念':'展示概念'}</button></div>`:''}${room.concept?`<p>${esc(room.concept)}</p>`:teacher?'<p class="micro">需要时展示定义与依据，再结合例题解释。</p>':''}</section>`:''}
    <article class="question-card"><div class="card-meta"><div class="flex wrap">${teacherLabels?`<span class="pill">${esc(catalog.levels[q.level])}</span>`:''}<span class="pill outline">${q.source.book==='normal'?'普通版':'增强版'}</span>${q.role==='practice'?'<span class="pill gold">练一练</span>':''}</div><span class="source-tag">${teacherLabels?q.groupId+' · ':''}${String(index+1).padStart(2,'0')}</span></div><h2>${q.title}</h2><p class="prompt">${esc(q.prompt)}</p>
    ${q.table?`<table class="problem-table"><thead><tr>${q.table.headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${q.table.rows.map(row=>`<tr>${row.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`:''}${q.figure?figure(q.figure):''}${q.diagram?`<img class=upper-diagram src="${esc(q.diagram)}" alt="题目原图">`:''}${q.note?`<p class="question-note">${q.note}</p>`:''}
    <div class="question-footer"><p>${sourceName(q)}</p>${q.source.image||q.diagram?`<button class="source-btn" data-action="source">${icon('book')} ${q.source.image?'查看原页':'查看原图'}</button>`:''}</div></article>
    <div class="think-prompt">${icon('idea')}<div>${room.mode==='practice'?'先独立写下思路。遇到困难也可以说出卡住的那一步。':q.discuss || '先说说：题目要我们求什么？你准备从哪一个关系开始？'}</div></div>
    <section class="solution"><div class="flex spread"><div class="section-title">一起理清思路 <small>${q.steps.length} / ${q.stepCount} 步</small></div>${teacher?`<div class="solution-controls"><button class="btn secondary" data-action="hint">${q.hint?'收起提示':'给一点提示'}</button><button class="btn primary" data-action="step" ${q.steps.length>=q.stepCount?'disabled':''}>展开下一步 ${icon('arrow')}</button></div>`:''}</div>
    ${q.hint?`<div class="hint"><b>一点提示</b>${esc(q.hint)}</div>`:''}${q.steps.length?`<ol class="steps">${q.steps.map((s,i)=>`<li class="step"><span class="step-number">${i+1}</span><span>${esc(s)}</span></li>`).join('')}</ol>`:`<div class="solution-placeholder">${teacher?'先让学习者想一想，再逐步展开解法。':'先保留自己的想法，教师会在合适的时候展开解法。'}</div>`}
    ${q.answer?`<div class="answer"><span>我们得到的结果</span>${esc(q.answer)}</div>`:''}${teacher&&q.steps.length?'<button class="text-btn" data-action="reset-steps">收起解法，重新试一遍</button>':''}</section>
    <section class="board-panel"><div class="flex spread"><div class="section-title">${icon('chat')} 我们的共同板书</div>${teacher?'<button class="text-btn" data-action="save-board">保存并同步</button>':''}</div>${teacher?`<textarea id="board" maxlength="4000" placeholder="写下数量关系、关键追问，或学习者说出的好想法…">${esc(board)}</textarea><div class="micro">点击“保存并同步”后，学习者也能看到。</div>`:`<div class="board-text">${room.board?esc(room.board):'<span class="muted">这里会留下我们一起整理的想法。</span>'}</div>`}</section>
    ${teacher?`<div class="bottom-nav"><button class="btn secondary" data-action="prev" ${index===0?'disabled':''}>${icon('back')} 上一题</button><span class="bottom-counter">第 ${index+1} / ${catalog.questions.length} 题</span><button class="btn primary" data-action="next" ${index===catalog.questions.length-1?'disabled':''}>下一题 ${icon('arrow')}</button></div>`:''}</main>`;
}
function responseHTML(r) {
  return `<div class="response-item"><div class="flex spread"><div class="flex"><div class="avatar">${esc(r.name.slice(0,1))}</div><span class="response-name">${esc(r.name)}</span></div><time class="response-time">${time(r.at)}</time></div><p>${esc(r.text)}</p><span class="pill ${r.feeling==='need-help'?'gold':''}">${feelingNames[r.feeling]}</span><div class="support">提交时：${r.support.steps ? `已展开 ${r.support.steps} 步` : r.support.hint?'已给提示':'未展开提示与解法'} · ${r.support.mode==='practice'?'独立练习':'共同讲题'}${priorSupport(r)}</div></div>`;
}
function rightPanel() {
  const q=room.question, teacher=room.role==='teacher', responses=room.responses.filter(r=>r.questionId===q.id).slice().reverse(), draft=drafts.get(q.id)||{text:'',feeling:''}, progress=room.progress[q.id]?.status;
  return `<aside class="right-panel"><div class="flex spread"><h2 class="panel-heading">${teacher?'听听学习者怎么想':'说说你的想法'}</h2><span class="count">${teacher?`${room.learnerCount} 人`:'我的记录'}</span></div><p class="panel-sub">${teacher?'答案之外，留意他是怎样走到这一步的。':'不用急着答对。说出思路，也是理解的一部分。'}</p>
    ${teacher?`<div class="goal-card"><div class="eyebrow">这道题，我们想弄明白</div><p>${esc(q.purpose)}</p></div>`:''}
    ${teacher?'':`<form id="response-form" class="learner-form"><label class="label" for="answer-text">我的答案、思路或问题</label><textarea id="answer-text" name="text" maxlength="2000" placeholder="我先想到……因为……\n我卡住的地方是……" required>${esc(draft.text)}</textarea><label class="label spaced">现在的我</label><div class="feeling-options">${Object.entries(feelingNames).map(([v,n])=>`<label><input type="radio" name="feeling" value="${v}" ${draft.feeling===v?'checked':''} required>${n}</label>`).join('')}</div><button type="submit" class="btn primary">把想法告诉老师 ${icon('arrow')}</button><p class="saved-note">提交后教师可见，也会保留在课堂记录中。</p></form>`}
    <div class="responses-head"><span>${teacher?'当前题目的交流':'我在这道题的记录'}</span><span class="count">${responses.length}</span></div><div>${responses.length?responses.map(responseHTML).join(''):`<div class="empty-response">${icon('chat')}${teacher?'还没有收到反馈。<br>可以先请学习者说出第一步。':'你的第一次尝试，会出现在这里。'}</div>`}</div>
    ${teacher&&isUpper()?methodPanel():''}
    ${teacher?`<div class="observations"><h3>记录这次观察</h3><div class="observation-buttons">${Object.entries(progressNames).map(([v,n])=>`<button data-action="progress" data-value="${v}" class="${progress===v?'active':''}">${progress===v?icon('check'):'<span class="nav-dot"></span>'}${n}</button>`).join('')}</div><p class="suggestion">${progress==='revisit'?'先保留在当前难度，用图、份数或表格再解释一次。':progress==='independent'?'下一题可只增加一个主要要求，看看是否仍能自己解释。':'听懂讲解与独立完成分别记录；结合实际表现决定下一题。'}</p></div><details class="private-guide" id="guide"><summary>教师备课卡 · 同屏时请用专注模式</summary><div class="guide-content">${q.guide.prerequisites?`<h4>先备与教学要点</h4><p>${esc(q.guide.prerequisites.join('；'))}</p><p>${esc(q.guide.teachingConcept)}</p>`:''}<h4>讲解路径</h4><ol>${q.guide.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol><h4>易错点</h4><p>${esc(q.guide.misconception)}</p>${q.guide.alternative?`<h4>另一种方法</h4><p>${esc(q.guide.alternative)}</p>`:''}${q.guide.teacherNote?`<h4>题目核验说明</h4><p>${esc(q.guide.teacherNote)}</p>`:''}<h4>教师笔记（学习者不可见）</h4><textarea id="teacher-note" maxlength="4000" placeholder="观察到什么，下次怎样调整…">${esc(noteDraft ?? room.teacherNote)}</textarea><button class="text-btn" data-action="save-note">保存笔记</button></div></details>`:''}</aside>`;
}
function methodPanel(){
  const m=room.methodState;
  const select=(id,title,values)=>`<label class="label" for="${id}">${title}</label><select id="${id}" data-method-draft>${values.map(v=>`<option>${v}</option>`).join('')}</select>`;
  return `<section class="method-panel"><h3>本方法教学与观察</h3><p class="micro">${m.ready?'已有教学或独立初检证据，可使用本方法练习题。':'先完成本方法教学并记录，再换题独立练习。第1章可先初检。'}${m.gap?' '+esc(m.gap):''}</p><label class="label" for="teaching-evidence">实际教学观察 / 学习者原话</label><textarea id="teaching-evidence" data-method-draft maxlength="2000" placeholder="记录实际发生的讲解与学习者解释。"></textarea><button class="btn secondary" data-action="record-teaching">记录本方法已教学</button>
  <details id="method-observation"><summary>记录作答依据与下一步</summary>
  ${select('ob-basis','观察依据',['课堂讲解','初始检查','独立练习'])}
  ${['方法选择','执行过程','解释依据'].map((title,i)=>select('ob-r'+i,title,['未观察','需补教','部分完成','本次独立完成'])).join('')}
  ${select('ob-support','支持程度',['未记录','无提示','一般提醒','提示方法','示范步骤'])}
  <label class="label" for="ob-evidence">实际作答证据与卡点</label><textarea id="ob-evidence" data-method-draft maxlength="2000"></textarea>
  ${select('ob-next','下一步',['暂不判断，继续收集证据','回到先备知识','同方法换表示补讲','本方法继续独立练习','进入下一方法','另备不同题做隔次检查'])}
  <button class="btn secondary" data-action="record-observation">保存方法观察</button></details>
  <details><summary>本方法记录 · ${m.events.length}条</summary>${m.events.slice().reverse().map(e=>`<p class="micro">${new Date(e.time).toLocaleString('zh-CN')} · ${e.type==='teaching'?'教学':e.basis}<br>${esc(e.note||e.evidence)}${e.support?'<br>支持：'+esc(e.support)+'；下一步：'+esc(e.next):''}</p>`).join('')}</details></section>`;
}
function renderRoom() {
  const active=document.activeElement, activeId=active?.id, selectionStart=active?.selectionStart, selectionEnd=active?.selectionEnd;
  const methodOpen=$('#method-observation')?.open;
  const guideOpen=$('#guide')?.open, sidebarScroll=$('.sidebar')?.scrollTop||0;
  const teacher=room.role==='teacher';
  document.title=`${room.title} · Momo 数学`;
  document.body.classList.toggle('focused',focusMode);
  $('#app').innerHTML=`<header class="topbar"><div class="flex">${brand}<span class="room-title">${esc(room.title)}</span></div><div class="flex toolbar"><div class="connection ${online?'':'offline'}"><span class="dot"></span>${online?'课堂已连接':'正在重新连接'}</div><span class="room-code">课堂码 <b>${room.code}</b></span>${teacher?`<a class="btn secondary" href="/assessments.html#room=${room.code}">测试组卷</a><button class="btn secondary" data-action="share">${icon('share')} 邀请加入</button><button class="text-btn" data-action="focus" aria-label="${focusMode?'退出专注模式':'专注讲题模式'}">${icon('expand')}</button>`:''}<button class="text-btn" data-action="history" aria-label="查看课堂记录">${icon('book')}</button><button class="text-btn" data-action="home">返回</button></div></header>${online?'':'<div class="error-banner">暂时无法同步。请保持页面打开，连接恢复后会自动更新。</div>'}<div class="shell ${teacher?'':'learner-shell'}">${teacher?sidebar():''}${mainPanel()}${rightPanel()}</div>`;
  if(guideOpen&&$('#guide'))$('#guide').open=true;
  if(methodOpen&&$('#method-observation'))$('#method-observation').open=true;
  for(const [id,value] of Object.entries(methodDrafts.get(room.question.id)||{})){if(document.getElementById(id))document.getElementById(id).value=value;}
  if($('.sidebar'))$('.sidebar').scrollTop=sidebarScroll;
  if(activeId&&$(`#${activeId}`)){const el=$(`#${activeId}`);el.focus({preventScroll:true});if(typeof selectionStart==='number'&&el.setSelectionRange)el.setSelectionRange(selectionStart,selectionEnd);}
}
async function enter(code,key,state) {
  const generation=++sessionGeneration; auth={code,key}; room=null;
  const nextRoom=state||await api(`/rooms/${code}`);
  if(generation!==sessionGeneration)return;
  const nextCatalog=await api(`/rooms/${code}/catalog`);
  if(generation!==sessionGeneration)return;
  room=nextRoom; catalog=nextCatalog; selectedCurriculum=room.curriculumId||'6b'; openGroup=room.question.groupId;
  drafts.clear(); boardDrafts.clear(); methodDrafts.clear(); noteDraft=undefined; filter='all'; search=''; mobileRoute=false;
  remember({code,key,role:room.role,title:room.title,curriculumId:room.curriculumId});
  history.replaceState(null,'',`#room=${code}&role=${room.role}`); online=true; renderRoom();
}
async function update(data) {
  if(busy)return false; busy=true;
  const generation=sessionGeneration;
  document.querySelectorAll('button[data-action]').forEach(button=>{button.disabled=true;});
  try { const state=await api(`/rooms/${room.code}`,'PATCH',data); if(generation!==sessionGeneration)return false; if(state.revision>=room.revision)room=state; online=true;renderRoom();return true; }
  catch(e){if(generation!==sessionGeneration)return false;toast(e.message); if(e.status===409){busy=false;await refresh(true);}return false;}
  finally{busy=false;if(room)renderRoom();}
}
async function refresh(force=false) {
  if(!room||polling||busy)return;polling=true;
  const generation=sessionGeneration;
  try{
    const state=await api(`/rooms/${room.code}${force?'':`?since=${room.revision}`}`);
    if(generation!==sessionGeneration||!room)return;
    const recovered=!online;online=true;
    if(!state.unchanged&&state.revision>=room.revision){const previous=room.question.id;room=state;if(previous!==room.question.id){openGroup=room.question.groupId; if(room.role==='learner')toast('教师切换了题目，上一题的未提交想法仍保留在当前页面会话中。');}renderRoom();}
    else if(recovered)renderRoom();
  }catch(e){if(generation!==sessionGeneration||!room)return;if(online){online=false;renderRoom();}if(e.status===401||e.status===404){toast(e.message);auth=null;showWelcome();}}
  finally{polling=false;}
}
function openDialog(title,body,wide=false){const dlg=$('#dialog');dlg.className=wide?'source-dialog':'';$('#dialog-content').innerHTML=`<div class="dialog-head"><h2>${title}</h2><button class="text-btn" data-action="close-dialog" aria-label="关闭">${icon('close')}</button></div><div class="dialog-body">${body}</div>`;dlg.showModal();}
function shareDialog(){const url=`${location.origin}/#join=${room.code}`;openDialog('一起加入这间课堂',`<p class="micro">学习者在已连接 Tailscale 的设备上打开链接，填写称呼即可加入。</p><div class="share-code">${room.code}</div><label class="label" for="share-url">学习者入口</label><input id="share-url" value="${esc(url)}" readonly><div class="dialog-actions"><button class="btn secondary" data-action="copy-link">复制链接</button><a class="btn primary" href="${url}" target="_blank" rel="noopener">打开学习者入口 ↗</a></div><p class="micro spaced">教师入口保存在当前浏览器的“最近课堂”中。课堂码仅用于加入，不包含教师权限。</p>`);}
async function copyLink(){const input=$('#share-url');try{await navigator.clipboard.writeText(input.value);toast('学习者链接已复制。');}catch{input.select();const ok=document.execCommand('copy');toast(ok?'学习者链接已复制。':'请复制已选中的链接。');}}
async function exportRecord(){const generation=sessionGeneration,code=room.code;const data=await api(`/rooms/${code}/export`);if(generation!==sessionGeneration)return;const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`数学课堂-${code}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
function historyDialog(){openDialog('这间课堂的学习记录',`<p class="micro">${room.role==='teacher'?'自述理解程度是交流线索，是否掌握还需结合独立作答。':'这里保存着你提交过的思路。'}</p>${room.responses.length?room.responses.slice().reverse().map(r=>`<div class="history-row"><h3>${esc(qById(r.questionId)?.title||r.questionId)} · ${esc(r.name)}</h3><p>${esc(r.text)}</p><small>${feelingNames[r.feeling]} · ${new Date(r.at).toLocaleString('zh-CN')} · 已展开 ${r.support.steps} 步${r.support.hint?'，已给提示':''}${priorSupport(r)}</small></div>`).join(''):'<p class="micro">还没有提交记录。</p>'}${room.role==='teacher'?'<div class="dialog-actions"><button class="btn secondary" data-action="export">导出课堂记录</button></div>':''}`);}

document.addEventListener('change',event=>{if(event.target.id==='curriculum-select'){selectedCurriculum=event.target.value;showWelcome();}});
document.addEventListener('input',event=>{
  if(event.target.hasAttribute('data-method-draft')&&room){methodDrafts.set(room.question.id,{...(methodDrafts.get(room.question.id)||{}),[event.target.id]:event.target.value});}
  if(event.target.id==='search'){search=event.target.value;renderRoom();}
  if(event.target.id==='answer-text'){const d=drafts.get(room.question.id)||{};drafts.set(room.question.id,{...d,text:event.target.value,requestId:undefined});}
  if(event.target.name==='feeling'){const d=drafts.get(room.question.id)||{};drafts.set(room.question.id,{...d,feeling:event.target.value,requestId:undefined});}
  if(event.target.id==='board')boardDrafts.set(room.question.id,event.target.value);
  if(event.target.id==='teacher-note')noteDraft=event.target.value;
});
document.addEventListener('submit',async event=>{
  const form=event.target;if(!['create-form','join-form','response-form'].includes(form.id))return;
  event.preventDefault();if(busy)return;busy=true;const button=$('button[type=submit]',form);button.disabled=true;
  const generation=sessionGeneration;
  try{
    if(form.id==='create-form'){auth=null;const result=await api('/rooms','POST',{title:$('#class-title').value,curriculumId:$('#curriculum-select').value});if(generation===sessionGeneration)await enter(result.code,result.key,result.state);}
    if(form.id==='join-form'){auth=null;const code=$('#join-code').value.trim().toUpperCase();if(!/^[A-Z2-9]{6}$/.test(code))throw Error('请填写 6 位课堂码。');const result=await api(`/rooms/${code}/join`,'POST',{name:$('#learner-name').value});if(generation===sessionGeneration)await enter(code,result.key,result.state);}
    if(form.id==='response-form'){
      const qid=room.question.id, d=drafts.get(qid)||{text:$('#answer-text').value,feeling:new FormData(form).get('feeling')};
      const requestId=d.requestId||`${Date.now()}-${Math.random().toString(36).slice(2)}`;drafts.set(qid,{...d,requestId});
      const state=await api(`/rooms/${room.code}/responses`,'POST',{questionId:qid,text:d.text,feeling:d.feeling,requestId});
      if(generation!==sessionGeneration)return;
      if(state.revision>=room.revision)room=state;
      if(drafts.get(qid)?.requestId===requestId)drafts.delete(qid);renderRoom();toast('想法已提交，老师可以看到了。');
    }
  }catch(e){if(generation!==sessionGeneration)return;toast(e.message);if(e.status===409){busy=false;await refresh(true);}}
  finally{busy=false;if(button.isConnected)button.disabled=false;}
});
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action]');if(!button)return;
  const action=button.dataset.action;
  try{
    if(action==='entry-tab'){activeTab=button.dataset.value;showWelcome(new URLSearchParams(location.hash.slice(1)).get('join')||'',false);}
    if(action==='resume'){const entry=getSaved().find(s=>s.code===button.dataset.code&&s.role===button.dataset.role);if(entry)await enter(entry.code,entry.key);}
    if(action==='group'){openGroup=openGroup===button.dataset.id?'':button.dataset.id;renderRoom();}
    if(action==='filter'){filter=button.dataset.value;renderRoom();}
    if(action==='route'){mobileRoute=!mobileRoute;renderRoom();}
    if(action==='question'){mobileRoute=false;openGroup=qById(button.dataset.id).groupId;await update({questionId:button.dataset.id});}
    if(action==='mode')await update({expectedQuestionId:room.question.id,mode:button.dataset.value});
    if(action==='concept')await update({expectedQuestionId:room.question.id,conceptVisible:!room.concept});
    if(action==='record-teaching'){const qid=room.question.id;if(await update({expectedQuestionId:qid,teaching:{note:$('#teaching-evidence').value}})){methodDrafts.delete(qid);renderRoom();toast('方法教学记录已保存在课堂中。');}}
    if(action==='record-observation'){const qid=room.question.id;const observation={basis:$('#ob-basis').value,selection:$('#ob-r0').value,execution:$('#ob-r1').value,explanation:$('#ob-r2').value,support:$('#ob-support').value,evidence:$('#ob-evidence').value,next:$('#ob-next').value};if(await update({expectedQuestionId:qid,observation})){methodDrafts.delete(qid);renderRoom();toast('作答依据与下一步已保存。');}}
    if(action==='hint')await update({expectedQuestionId:room.question.id,hintVisible:!room.question.hint});
    if(action==='step')await update({expectedQuestionId:room.question.id,revealed:room.question.steps.length+1});
    if(action==='reset-steps')await update({expectedQuestionId:room.question.id,revealed:0,hintVisible:false,...(isUpper()?{conceptVisible:false}:{})});
    if(action==='save-board'){const qid=room.question.id;const ok=await update({expectedQuestionId:qid,board:$('#board').value});if(ok&&room.question.id===qid){boardDrafts.delete(qid);toast('板书已保存并同步。');}}
    if(action==='save-note'){const ok=await update({teacherNote:$('#teacher-note').value});if(ok){noteDraft=undefined;toast('教师笔记已保存。');}}
    if(action==='progress')await update({expectedQuestionId:room.question.id,progress:button.dataset.value});
    if(action==='prev'||action==='next'){const i=catalog.questions.findIndex(q=>q.id===room.question.id)+(action==='next'?1:-1);const q=catalog.questions[i];if(q){openGroup=q.groupId;await update({questionId:q.id});window.scrollTo({top:0,behavior:'smooth'});}}
    if(action==='focus'){focusMode=!focusMode;renderRoom();}
    if(action==='share')shareDialog();
    if(action==='copy-link')await copyLink();
    if(action==='source')openDialog(sourceName(room.question),`<p class="micro">PDF 第 ${room.question.source.pdf} 页。${room.question.source.image?'原页包含其他题目，请对照题号阅读。':'当前显示本题原图裁切。'}</p><img src="${room.question.source.image||room.question.diagram}" alt="${sourceName(room.question)}所在习题原页">`,true);
    if(action==='close-dialog')$('#dialog').close();
    if(action==='history')historyDialog();
    if(action==='export')await exportRecord();
    if(action==='home'){auth=null;history.replaceState(null,'',location.pathname);showWelcome();}
  }catch(e){toast(e.message);}
});
async function boot(){
  try{catalog=await api('/catalog?curriculum='+selectedCurriculum);const hash=new URLSearchParams(location.hash.slice(1)),join=hash.get('join'),code=hash.get('room');
    if(join)showWelcome(join.toUpperCase());else if(code){const saved=getSaved().find(s=>s.code===code&&(!hash.get('role')||s.role===hash.get('role')));if(saved)await enter(saved.code,saved.key);else showWelcome(code);}else showWelcome();
  }catch(e){$('#app').innerHTML=`<div class="loading"><div><h2>课堂暂时没有连接上</h2><p>${esc(e.message)}</p><button class="btn primary" id="retry">重新连接</button></div></div>`;$('#retry').onclick=boot;}
}
window.addEventListener('hashchange',()=>{if(new URLSearchParams(location.hash.slice(1)).has('join')){auth=null;showWelcome(new URLSearchParams(location.hash.slice(1)).get('join'));}});
setInterval(()=>refresh(),1600);
boot();
