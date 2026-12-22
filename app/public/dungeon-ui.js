import { esc, safeImage } from './flow-common.js';

export function topicList(dungeon, number) {
  const choices = dungeon.stages.map(stage => {
    const exercises = stage.tasks.slice(1);
    const done = exercises.every(q => q.status === 'learned');
    const retry = exercises.some(q => q.status === 'retry');
    const assigned = stage.number === dungeon.assigned && !done;
    const label = done ? '已点亮' : retry ? '待重练' : assigned ? '本次练习' : '';
    const badge = done ? '✓' : retry ? '⚑' : '★';
    return `<button type="button" data-topic="${stage.number}" aria-pressed="${number === stage.number}"
      aria-label="第 ${stage.number} 关 ${esc(stage.title)} ${label}">
      <span>${String(stage.number).padStart(2, '0')}</span>${esc(stage.title)}
      ${label ? `<b class="${done ? 'du-complete' : 'du-target'}" title="${label}">${badge}</b>` : ''}
    </button>`;
  });
  return `<section class="du-topics" aria-label="一元一次方程专题目录">
    <div><h2>一元一次方程</h2><span>六上 · 课后提高 · 12 个专题</span></div>
    <div class="du-grid">${choices.join('')}</div></section>`;
}

export function questionImage(question, solution = false) {
  const src = solution ? question.answer : question.pic;
  if (!safeImage(src)) return '<p role="alert">图片暂时无法显示，请重新打开本题。</p>';
  const title = solution ? '解答' : '题目';
  return `<button type="button" class="du-image" aria-label="放大${title}" title="点图片放大">
    <img src="${esc(src)}" alt="${esc(question.id)} ${title}"></button>`;
}

export function solutionPanel(question) {
  return `<div class="du-solution"><div><strong>关键步骤</strong><p>${esc(question.check)}</p>
    ${question.note ? `<p class="du-caution">${esc(question.note)}</p>` : ''}</div>
    <details><summary>完整解答</summary>${questionImage(question, true)}</details></div>`;
}

// Use a separate modal for zoom so a learner's open example keeps its place.
function zoom(image) {
  const dialog = document.createElement('dialog');
  dialog.className = 'du-zoom';
  dialog.setAttribute('aria-label', '放大查看');
  dialog.innerHTML = `<div><strong>${esc(image.alt)}</strong><button type="button" autofocus>关闭</button></div>
    <section tabindex="0" aria-label="可滚动查看大图"><button type="button" aria-label="切换图片大小"></button></section>`;
  const toggle = dialog.querySelector('section button');
  toggle.append(image.cloneNode());
  toggle.onclick = () => toggle.classList.toggle('du-fit');
  dialog.querySelector('div button').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

if (typeof document !== 'undefined') document.addEventListener('click', event => {
  const image = event.target.closest('button.du-image')?.querySelector('img');
  if (image) zoom(image);
});
