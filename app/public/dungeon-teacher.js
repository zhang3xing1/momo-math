import { esc, safeImage } from './flow-common.js';
import { topicList, questionImage, solutionPanel } from './dungeon-ui.js';

const roles = ['例题', '跟练', '关底挑战'];
const number = stage => String(stage.number).padStart(2, '0');
const complete = stage => stage.tasks.slice(1).every(item => item.status === 'learned');

function progress(dungeon) {
  const exercises = dungeon.stages.flatMap(stage => stage.tasks.slice(1));
  const count = status => exercises.filter(item => item.status === status).length;
  return `<span class="dt-metric">已点亮 <b>${dungeon.stages.filter(complete).length} / 12</b> 关</span> <span class="dt-metric">已学会 <b>${count('learned')} / 24</b> 题</span> <span class="dt-metric">待重练 <b>${count('retry')}</b> 题</span>`;
}

export function teacherSummary(dungeon) {
  if (!dungeon) return '';
  return `<article class="card dt-summary"><div><h2>专题副本 · 一元一次方程</h2>
    <p>${progress(dungeon)}</p></div><button data-action="dungeon">查看专题</button></article>`;
}

function selfReport(stage) {
  return stage.tasks.slice(1).map((item, index) => {
    const status = item.status === 'learned' ? '已学会' : item.status === 'retry' ? '待重练'
      : item.opened ? '已打开' : '未开始';
    return `<li><strong>${roles[index + 1]} · ${esc(item.id)}</strong><span>${status}</span>
      ${item.help.length ? `<small>${item.help.map(esc).join('、')}</small>` : ''}</li>`;
  }).join('');
}

function prepNotes(stage, question) {
  return `<aside class="dt-notes"><h3>备课提示</h3>
    <p><b>先问孩子</b>${esc(question.first)}</p>
    <p><b>讲法</b>${esc(stage.guide)}</p>
    <p><b>易错</b>${esc(question.trap)}</p>
    <p><b>过关观察</b>${esc(stage.goal)}</p>
    <h3>本关自评</h3><ul>${selfReport(stage)}</ul></aside>`;
}

function heading(name, dungeon, selected) {
  const assigned = dungeon.stages.find(stage => stage.number === dungeon.assigned);
  const label = assigned ? `${number(assigned)} ${esc(assigned.title)}${complete(assigned) ? '（已完成）' : ''}` : '自由选题';
  return `<header class="dt-toolbar">
      <button data-action="dungeon-back">← 返回教学</button>
      <strong>${esc(name)} · 专题副本</strong>
      <button data-action="dungeon-refresh">刷新进度</button>
    </header>
    ${topicList(dungeon, selected)}
    <section class="dt-policy">
      <label><input id="dungeon-release" type="checkbox" ${dungeon.enabled ? 'checked' : ''}>
        <span>本章已讲完，开放专题<small>${dungeon.enabled ? '孩子可以选择全部 12 关' : '当前仅供备课，孩子看不到入口'}</small></span></label>
      <div>${progress(dungeon)}<small>本次练习　${label}</small></div>
    </section>`;
}

export function teacherPanel({ name, dungeon, selected, index, question, project }) {
  const stage = dungeon.stages.find(item => item.number === selected);
  const options = dungeon.stages.map(item => `<option value="${item.number}" ${item === stage ? 'selected' : ''}>${number(item)}　${esc(item.title)}</option>`).join('');
  const tools = stage.tasks.map((item, slot) => `<button data-action="dungeon-task" data-index="${slot}"
    aria-pressed="${index === slot}">${roles[slot]} · ${esc(item.id)}</button>`).join('');
  return `<main class="dt-view ${project ? 'dt-project' : ''}" tabindex="-1">
    ${project ? '' : heading(name, dungeon, selected)}
    <section class="dt-lesson">
      <div class="dt-bar"><div>
        ${project ? `<select id="dt-level" aria-label="选择专题">${options}</select>` : `<h2 tabindex="-1">第 ${number(stage)} 关 · ${esc(stage.title)}</h2><p>${esc(stage.aim)}</p>`}
      </div><div class="dt-buttons">
        ${project ? '' : `<button data-action="dungeon-assign">${dungeon.assigned === selected ? '取消本次练习' : '设为本次练习'}</button>`}
        <button class="primary" data-action="dungeon-project">${project ? '返回备课' : '课堂展示'}</button>
      </div></div>
      <div class="dt-body"><article><div class="dt-buttons">${tools}
        ${project ? '' : '<button data-action="dungeon-print">打印两道练习</button>'}
      </div>${questionImage(question)}${project ? '' : solutionPanel(question)}</article>
      ${project ? '' : prepNotes(stage, question)}</div>
    </section>
  </main>`;
}

// This separate print tree contains only the two prompts. A stale request cannot open a print dialog.
export function exerciseSheet(stage, questions) {
  if (questions.length !== 2 || questions.some((q, i) => !safeImage(q.pic) || q.id !== stage.tasks[i+1].id))
    throw Error('练习题没有准备好，请重新读取专题。');
  return questions.map((q, i) => `<article><h2>第 ${number(stage)} 关 · ${esc(stage.title)}　练习 ${i+1}　姓名 ________</h2>
    <img alt="练习 ${i+1}" src="${esc(q.pic)}"></article>`).join('');
}

export async function printExercises(stage, present, signal) {
  const questions = await Promise.all(stage.tasks.slice(1).map(item => present(item.id)));
  signal.throwIfAborted();
  const sheet = document.createElement('section');
  sheet.className = 'dt-print';
  sheet.innerHTML = exerciseSheet(stage, questions);
  const images = Array.from(sheet.querySelectorAll('img'));
  await Promise.all(images.map(image => image.decode()));
  signal.throwIfAborted();
  document.body.append(sheet);
  try { window.print(); } finally { sheet.remove(); }
}
