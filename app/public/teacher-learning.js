import {esc} from './flow-common.js';
import {termLabel} from './flow-quota-ui.js';

const flag = `<svg aria-hidden="true" viewBox="0 0 22 22" width="22" height="22">
  <path d="M4 20V2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  <path d="M5 2L21 7L5 13Z" fill="#ffad59"/>
</svg>`;

const trail = `<svg class="entry-trail" aria-hidden="true" viewBox="0 0 260 160" fill="none">
  <g stroke="#c7d5bf"><path d="M20 26H242M20 62H242M20 98H242M20 134H242M40 10V150M76 10V150M112 10V150M148 10V150M184 10V150M220 10V150"/></g>
  <path d="M15 126Q79 153 103 69L161 110L221 49" fill="#dae8d3" stroke="#265e49" stroke-linejoin="round" stroke-width="3"/>
  <path d="M103 69L103 134H15M220 49V134H161V110" stroke="#265e49" stroke-width="2" stroke-dasharray="4 5"/>
  <path d="M220 49V7" stroke="#265e49" stroke-width="3" stroke-linecap="round"/>
  <path d="M222 7L254 17L222 28Z" fill="#ed833b"/>
  <g fill="#fffefa" stroke="#265e49" stroke-width="3"><circle cx="15" cy="126" r="6"/><circle cx="103" cy="69" r="6"/><circle cx="161" cy="110" r="6"/><circle cx="220" cy="49" r="6"/></g>
  <path d="M63 22L66 33L77 36L66 39L63 50L60 39L49 36L60 33Z" fill="#ed833b"/>
</svg>`;

export function learnerSession(){
  try {
    const saved=JSON.parse(sessionStorage.getItem('momo-learning'));
    if(saved?.id && saved.learnerKey)return saved;
  } catch {}
  return null;
}

export function entryPanel(entries){
  const session=learnerSession();
  const profiles=[...entries];
  if(session && !profiles.some(entry=>entry.id===session.id))profiles.unshift({id:session.id,name:'我的学习档案'});
  return `<main class="entry flow-home">
    <div class="brand"><b>m.</b>Momo 数学</div>
    <div class="entry-intro"><div><h1>从一道题开始。</h1>
      <p>在学习地图上选题，用纸笔试试。<br>想再想想的题，可以先留着。</p></div>${trail}</div>
    ${profiles.length?`<section class="card"><h2>打开学习档案</h2>
      ${profiles.map(entry=>`<div class="entry-profile" role="group" aria-label="${esc(entry.name)}">
        <strong>${esc(entry.name)}</strong>
        <button class="primary flow-learn" data-action="learn" data-id="${esc(entry.id)}">${flag}继续学习</button>
        ${entry.key?`<button data-action="open" data-id="${esc(entry.id)}">教师入口</button>`:''}
      </div>`).join('')}
    </section>`:''}
    <section class="card entry-create">
      <h2>${entries.length?'新建学习档案':'教师入口'}</h2>
      <p>每位学习者使用一份档案，分别保存学习进度、教学记录和纸卷。</p>
      <form id="create"><label for="name">新档案称呼</label><div class="row">
        <input id="name" name="name" required maxlength="40" placeholder="例如：小禾">
        <button class="primary" type="submit">创建档案</button>
      </div></form>
      <p class="muted">已有档案？请在这台设备上打开保存的教师入口链接。</p>
    </section>
    <footer class="row"><a href="/legacy.html">查看原六下课堂</a><a href="/legacy-upper6.html">查看原六上课堂</a></footer>
  </main>`;
}

export function profileNav(active){
  return `<nav class="profile-nav" aria-label="档案导航">
    <button data-action="learn" class="primary flow-learn">${flag}进入学习地图</button>
    <button data-action="learning-overview" ${active?'aria-current="page"':''}>学习概览</button>
    <button data-action="bank">题库管理</button>
  </nav>`;
}

export function learningPanel(map){
  const counts={learned:0,retry:0,breakthrough:0};
  const groups=[];
  for(const method of map.methods){
    const rows=[];
    for(const question of method.questions){
      const {status,breakthrough}=question;
      if(status!=='learned' && status!=='retry')continue;
      counts[status]++;
      const mastered = status === 'learned' && breakthrough;
      if(mastered)counts.breakthrough++;
      rows.push(`<li><span>${esc(question.id)}</span>
        <span class="self-rating ${status}">${status==='learned'?'我学会了':'先留着 · 再次探索'}</span>
        ${mastered?'<strong class="breakthrough">再次探索后学会</strong>':''}</li>`);
    }
    if(!rows.length)continue;
    groups.push(`<article class="learning-method">
      <div class="toolbar"><div>
        <p>${esc(method.chapterTitle)} <small>教材来源 · ${esc(termLabel(method.term))} · 第${esc(method.chapter)}章</small></p>
        <h3>${esc(method.id)} · ${esc(method.title)}</h3>
      </div><button data-action="method-teach" data-term="${esc(method.term)}" data-id="${esc(method.id)}">查看对应讲解</button></div>
      <ul aria-label="题号与自评">${rows.join('')}</ul>
    </article>`);
  }
  return `<section class="card learning-panel">
    <h2 tabindex="-1">学习概览</h2>
    <p>${esc(map.name)} · 按教学顺序查看可练题目的自评，单独记录，不计入纸卷成绩。</p>
    <div class="learning-counts">
      <span>我学会了 <b>${counts.learned}</b></span><span>其中再次探索后学会 <b>${counts.breakthrough}</b></span><span>再次探索 <b>${counts.retry}</b></span>
    </div>
    <p>选了「先留着」的题会进入「再次探索」。再次探索后选「我学会了」，就会单独标记。</p>
    ${groups.join('')||'<p class="empty">还没有自评记录。学习者在地图里选过「先留着」或「我学会了」后，这里会列出题号和方法。</p>'}
  </section>`;
}
