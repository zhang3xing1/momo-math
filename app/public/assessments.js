const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let catalog, credential, current, busy = false, pending = null;
const message = text => { $('#message').textContent = text; };
async function api(route, method = 'GET', data, raw = false) {
  const res = await fetch(route, { method, headers: { 'Content-Type':'application/json', Authorization:`Bearer ${credential.key}` }, ...(data ? { body:JSON.stringify(data) } : {}) });
  if (!res.ok) throw Error((await res.json()).error || '操作失败，请重试。');
  return raw ? res.text() : res.json();
}
const route = () => `/api/rooms/${credential.code}/assessments`;
function chosenChapters() { return [...document.querySelectorAll('[name=chapter]:checked')].map(el => Number(el.value)); }
function renderMethods() {
  const selected = new Set([...document.querySelectorAll('[name=method]:checked')].map(el => el.value));
  $('#method-list').innerHTML = catalog.methods.filter(m => chosenChapters().includes(m.chapter)).map(m => `<label class="method-option"><input type="checkbox" name="method" value="${esc(m.id)}" ${selected.has(m.id) ? 'checked' : ''}><span>${esc(m.title)}<small>第${m.chapter}章 · ${m.readyCount}道已就绪</small></span></label>`).join('');
}
function renderForm() {
  $('#setup').innerHTML = `<section class="assessment-card"><h2>选择本次测试范围</h2><p class="micro">当前题池 ${catalog.totalCount} 个条目，${catalog.readyCount} 个可独立出卷；${catalog.curriculumId==='6a'?'六上只从已教学或有独立初检证据的方法中出题；量角器操作缺口不凑题。':'缺少完整题干或原图的条目暂不抽取。'}</p><form id="assemble" class="assessment-form">
  <fieldset class="wide"><legend>章节</legend><div class="option-row">${catalog.chapters.map(c => `<label><input type="checkbox" name="chapter" value="${c.id}" checked>第${c.id}章 · ${esc(c.title)}</label>`).join('')}</div></fieldset>
  <div><label class="label" for="purpose">测试目的</label><select id="purpose" name="purpose">${catalog.purposes.map(p => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}</select><p class="micro">补测须选择具体方法；保持检查需核对上次学习日期和接触史。</p></div>
  <div><label class="label" for="count">计划题量</label><input id="count" name="count" type="number" min="1" max="36" value="14" required><p class="micro">题目不足会说明缺口，不跨范围凑数。</p></div>
  <div><label class="label" for="level">最高难度</label><select id="level" name="maxLevel"><option value="1">基础运用</option><option value="2">关系转换</option><option value="3" selected>综合应用</option><option value="4">包含选讲挑战</option></select></div>
  <div><label class="label" for="reuse">重复题处理</label><select id="reuse" name="reuse"><option value="avoid">避开本课堂已选用或已接触题</option><option value="allow">允许重复，用于复习或重做</option></select><p class="micro">未在本课堂记录，不代表学习者从未见过。</p></div>
  <details class="wide"><summary>具体方法：不勾选时，在所选章节内抽样</summary><div id="method-list" class="method-list"></div></details>
  <div class="wide"><button class="btn primary" type="submit">生成并保存新卷</button><p class="micro">生成即保留卷号、题目和当时标签。后续调整只作用于新卷。学习者卷用于阅读或打印，实际作答可另用纸笔。</p></div>
  </form></section>`;
  renderMethods();
}
function showPaper(paper) {
  current = paper;
  $('#result').innerHTML = `<section class="assessment-card"><h2>${esc(paper.purposeTitle)} · ${paper.items.length}题</h2><p class="micro">${esc(paper.id)} · ${new Date(paper.createdAt).toLocaleString('zh-CN')} · ${esc(paper.bankVersion)}<br>范围：${paper.chapterNames.map(c=>`第${c.id}章 ${esc(c.title)}`).join('、')}</p>
  <div class="paper-actions"><button class="btn primary" data-action="student">下载学习者卷</button><button class="btn secondary" data-action="teacher">导出教师资料</button></div>
  <ul class="warnings">${paper.warnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul>
  <details><summary>查看具体方法覆盖与判读规则</summary><p class="micro">${esc(paper.rubric.decision)}</p><p class="micro">${esc(paper.rubric.relationship)}<br>${esc(paper.rubric.execution)}<br>${esc(paper.rubric.explanation)}<br>${paper.rubric.support.map(esc).join('；')}</p><div class="table-scroll"><table class="coverage"><thead><tr><th>具体方法</th><th>本次可选</th><th>本卷抽到</th></tr></thead><tbody>${paper.coverage.map(m=>`<tr><td>${esc(m.title)}</td><td>${m.available}</td><td>${m.sampled}${!m.sampled?' · 未覆盖':''}</td></tr>`).join('')}</tbody></table></div></details>
  ${paper.items.map((q,i)=>`<article class="paper-question"><h3>第${i+1}题 · ${esc(q.methodTitle)}</h3><p class="micro">${q.source.book==='normal'?'普通版':'增强版'} 第${q.source.page}页 第${esc(q.source.number)}题 · ${esc(q.id)} · 难度${q.level}</p><p class="prompt">${esc(q.prompt)}</p>${q.diagram?`<img src="${esc(q.diagram)}" alt="题目原图">`:''}<div class="teacher-answer"><b>参考结果：</b>${esc(q.answer)}<br><b>解法：</b>${esc(q.method)}<br><b>判断依据：</b>${esc(q.methodEvidence)}<br><b>接触记录：</b>${esc(q.exposure.reasons.join('；') || '本课堂暂无记录，仍需询问课外接触情况')}${q.note?`<br>${esc(q.note)}`:''}</div></article>`).join('')}</section>`;
}
async function loadHistory() {
  const { papers } = await api(route());
  $('#history').innerHTML = `<h2>已保存的试卷</h2><p class="micro">点击查看当时的题目与规则。生成其他卷或扩充题库不会改写这些内容。</p>${papers.map(p=>`<div class="history-paper"><div>${esc(p.id)} · ${esc(p.purposeTitle)} · ${p.count}题<small>${p.chapterNames.map(c=>`第${c.id}章`).join('、')} · ${new Date(p.createdAt).toLocaleString('zh-CN')}</small></div><button class="btn secondary" data-action="open" data-id="${esc(p.id)}">查看此卷</button></div>`).join('') || '<p class="micro">还没有生成试卷。</p>'}`;
}
function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a');
  a.href=url; a.download=filename; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.addEventListener('change', event => { if(event.target.name==='chapter') renderMethods(); pending=null; });
document.addEventListener('submit', async event => {
  if(event.target.id!=='assemble')return;
  event.preventDefault(); if(busy)return; busy=true; message('正在组卷并保存…');
  const button=event.target.querySelector('button[type=submit]'); button.disabled=true;
  try {
    const options={chapters:chosenChapters(),methodIds:[...document.querySelectorAll('[name=method]:checked')].map(el=>el.value),
      purpose:$('#purpose').value,count:Number($('#count').value),maxLevel:Number($('#level').value),reuse:$('#reuse').value};
    const fingerprint=JSON.stringify(options);
    if(!pending||pending.fingerprint!==fingerprint)pending={fingerprint,id:globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`};
    const paper=await api(route(),'POST',{...options,requestId:pending.id});pending=null;
    showPaper(paper); await loadHistory(); message('新卷已保存。可下载学习者卷，或查看教师判读资料。');
    $('#result').scrollIntoView({behavior:'smooth',block:'start'});
  }catch(e){message(e.message);}finally{busy=false;button.disabled=false;}
});
document.addEventListener('click', async event => {
  const button=event.target.closest('[data-action]');if(!button||busy)return;
  busy=true;
  try{
    if(button.dataset.action==='open'){showPaper(await api(`${route()}/${button.dataset.id}`));$('#result').scrollIntoView({behavior:'smooth'});}
    if(button.dataset.action==='student')download(await api(`${route()}/${current.id}/student`,'GET',undefined,true),`${current.id}-学习者.html`,'text/html;charset=utf-8');
    if(button.dataset.action==='teacher')download(JSON.stringify(current,null,2),`${current.id}-教师.json`,'application/json');
  }catch(e){message(e.message);}finally{busy=false;}
});
async function boot(){
  try{
    const code=new URLSearchParams(location.hash.slice(1)).get('room');
    const saved=JSON.parse(localStorage.getItem('momo-classrooms-v1')||'[]');
    credential=saved.find(s=>s.role==='teacher'&&(!code||s.code===code));
    if(!credential)throw Error('请先在此浏览器创建或进入教师课堂，再打开测试组卷。');
    await api(`/api/rooms/${credential.code}`);
    $('#back-link').href=`/#room=${credential.code}&role=teacher`;
    catalog=await api(`/api/rooms/${credential.code}/assessment-catalog`);renderForm();await loadHistory();
  }catch(e){message(e.message);}
}
boot();
