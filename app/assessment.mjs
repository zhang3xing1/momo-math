import fs from 'node:fs';
import crypto from 'node:crypto';

const bank = JSON.parse(fs.readFileSync(new URL('./assessment-bank.json', import.meta.url), 'utf8'));
const clone = value => structuredClone(value);
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
export const purposes = [
  { id: 'check', title: '学完检查' }, { id: 'retest', title: '薄弱点补测' },
  { id: 'review', title: '累计复习' }, { id: 'retention', title: '保持与迁移检查' },
];
const methods = [...new Set(bank.items.map(q => q.methodId))].map(id => {
  const items = bank.items.filter(q => q.methodId === id), first = items[0];
  return { id, title: first.methodTitle, chapter: first.chapter, group: first.group,
    readyCount: items.filter(q => q.ready).length, levels: [...new Set(items.map(q => q.level))] };
});
export function assessmentCatalog() {
  return clone({ bankVersion: bank.version, chapters: bank.chapters, methods, purposes,
    readyCount: bank.items.filter(q => q.ready).length, totalCount: bank.items.length });
}
export const rubric = {
  relationship: '关系/方法 0—2：是否自主建立正确关系；接受合理的不同解法。',
  execution: '执行 0—1：结果、单位和表示是否正确，错误位置单列。',
  explanation: '依据 0—1：可用算式、文字、标图或口头解释，不以口语流畅度评分。',
  support: ['S0 无方法提示', 'S1 关系提示', 'S2 关键步骤提示', 'S3 示范后完成'],
  decision: '保留首答与提示后表现；一题通过只作初步证据；同一具体方法的变化题与隔次检查补充证据，不以总分自动判掌握。',
};
function normalize(input) {
  if (!Array.isArray(input.chapters) || (input.methodIds !== undefined && !Array.isArray(input.methodIds))) throw fail('章节与方法须为选项列表。');
  const chapters = [...new Set(input.chapters || [])];
  const methodIds = [...new Set(input.methodIds || [])];
  if (!chapters.length || chapters.some(id => !bank.chapters.some(c => c.id === id))) throw fail('请选择题库中已有的章节。');
  if (!purposes.some(p => p.id === input.purpose)) throw fail('请选择测试目的。');
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > 36) throw fail('题量须为1至36之间的整数。');
  if (![1,2,3,4].includes(input.maxLevel)) throw fail('难度范围无效。');
  if (!['avoid','allow'].includes(input.reuse)) throw fail('重复题策略无效。');
  if (methodIds.some(id => !methods.some(m => m.id === id && chapters.includes(m.chapter)))) throw fail('所选方法须属于已选章节。');
  if (input.purpose === 'retest' && !methodIds.length) throw fail('补测请至少选择一个具体方法。');
  return { chapters: bank.chapters.map(c => c.id).filter(id => chapters.includes(id)),
    methodIds: methods.map(m => m.id).filter(id => methodIds.includes(id)),
    purpose: input.purpose, count: input.count, maxLevel: input.maxLevel, reuse: input.reuse };
}
function exposure(q, room) {
  const reserved = (room.assessments || []).some(p => p.items.some(item => item.sourceKey === q.sourceKey));
  const prior = q.appQuestionId && room.exposureHistory?.[q.appQuestionId];
  const responded = q.appQuestionId && room.responses?.some(r => r.questionId === q.appQuestionId);
  const observed = q.appQuestionId && room.progress?.[q.appQuestionId];
  const currentlyShown = q.appQuestionId && room.questionId === q.appQuestionId;
  const reasons = [reserved && '已被本课堂试卷选用', (prior?.hint || prior?.steps > 0) && '课堂曾展示提示或解法',
    responded && '已有课堂作答', observed && '已有课堂观察记录', currentlyShown && '当前课堂正在展示本题'].filter(Boolean);
  return { reserved, classroomRecorded: !!(responded || observed || currentlyShown || prior?.hint || prior?.steps > 0),
    outsideClassroom: 'unknown', reasons };
}
export function buildAssessment(input, room) {
  const options = normalize(input);
  const targets = methods.filter(m => options.chapters.includes(m.chapter) && (!options.methodIds.length || options.methodIds.includes(m.id)));
  const ids = new Set(targets.map(m => m.id));
  const pool = bank.items.filter(q => ids.has(q.methodId));
  let eligible = pool.filter(q => q.ready && q.level <= options.maxLevel).map(q => ({ ...clone(q), exposure: exposure(q, room) }));
  if (options.reuse === 'avoid') eligible = eligible.filter(q => !q.exposure.reasons.length);
  if (!eligible.length) throw fail('当前条件下没有可用题。请调整方法、难度或允许重复；不会跨范围补题。', 409);
  // Prefer unreserved items, then easier items; shuffle ties for different variants.
  const ranked = eligible.map(q => ({ q, tie: crypto.randomInt(1_000_000) })).sort((a,b) =>
    a.q.exposure.reasons.length - b.q.exposure.reasons.length || a.q.level - b.q.level || a.tie - b.tie).map(x => x.q);
  const selected = [], groupCounts = new Map(), methodCounts = new Map();
  while (ranked.length && selected.length < options.count) {
    ranked.sort((a,b) => {
      const ga = groupCounts.get(a.group) || 0, gb = groupCounts.get(b.group) || 0;
      const ma = methodCounts.get(a.methodId) || 0, mb = methodCounts.get(b.methodId) || 0;
      return options.purpose === 'retest' ? ma - mb : ga - gb || ma - mb;
    });
    const q = ranked.shift(); selected.push(q);
    groupCounts.set(q.group, (groupCounts.get(q.group) || 0) + 1);
    methodCounts.set(q.methodId, (methodCounts.get(q.methodId) || 0) + 1);
  }
  // Interleave groups within each difficulty tier; do not expose teaching headings.
  const items = selected.sort((a,b) => a.level - b.level);
  for (let i = 1; i < items.length; i++) {
    if (items[i].group === items[i-1].group) {
      const j = items.findIndex((q,n) => n > i && q.level === items[i].level && q.group !== items[i-1].group);
      if (j > i) [items[i], items[j]] = [items[j], items[i]];
    }
  }
  const coverage = targets.map(m => {
    const sampled = items.filter(q => q.methodId === m.id).length;
    return { ...clone(m), available: eligible.filter(q => q.methodId === m.id).length, sampled,
      status: sampled > 1 ? 'sampled-twice' : sampled ? 'sampled-once' : 'not-sampled' };
  });
  const warnings = ['题目接触史仅依据本课堂记录；课外是否做过、见过解法需逐题核对。', '本卷是具体方法的抽样；覆盖次数不等于掌握结论。'];
  if (items.length < options.count) warnings.push(`可用题不足：计划${options.count}题，实际${items.length}题，未跨章节或方法凑数。`);
  if (coverage.some(m => !m.sampled)) warnings.push(`有${coverage.filter(m => !m.sampled).length}个目标方法未抽到题，请查看覆盖表。`);
  if (items.some(q => q.exposure.reasons.length)) warnings.push('包含重复或已有课堂接触记录的题，不能据此声称新题迁移。');
  if (options.purpose === 'retention') warnings.push('请由教师核对上次学习日期；本次未自动判断是否达到复测间隔。');
  return { id: `T-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    createdAt: new Date().toISOString(), options, purposeTitle: purposes.find(p => p.id === options.purpose).title,
    chapterNames: bank.chapters.filter(c => options.chapters.includes(c.id)),
    bankVersion: bank.version, sourceBankSha256: bank.sourceBankSha256, rulesVersion: 'assessment-1',
    items, coverage, warnings, rubric: clone(rubric), masteryConclusion: '尚无学习者作答，不判断掌握' };
}
export function requestFingerprint(input) { return JSON.stringify(normalize(input)); }
export function paperSummary(p) { return { id:p.id, createdAt:p.createdAt, options:p.options, purposeTitle:p.purposeTitle, chapterNames:p.chapterNames, count:p.items.length }; }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderStudentPaper(paper) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>数学学习检查 ${esc(paper.id)}</title><style>
  *{box-sizing:border-box}body{margin:0;background:#f5f5ee;color:#263c33;font:16px/1.9 "PingFang SC","Microsoft YaHei",sans-serif}main{max-width:800px;margin:24px auto;padding:36px;background:white}h1{font-size:26px}h2{font-size:19px}small{color:#65766c}.question{padding:20px 0;border-bottom:1px solid #d9dfd6;break-inside:avoid}.prompt{white-space:pre-line}.figure{display:block;max-width:100%;max-height:230px;margin:18px auto}.wide{width:560px;max-height:none}.space{height:140px;border-bottom:1px solid #d9dfd6}.status{font-size:12px;margin:12px 0}.source{font-size:11px}.instructions{padding:16px;background:#eff4ec}@page{size:A4;margin:16mm}@media print{body{background:white}main{margin:0;padding:0;max-width:none}.question{break-inside:avoid}h1{margin-top:0}}@media(max-width:600px){main{padding:20px;margin:0}}
  </style><main><h1>数学学习检查</h1><small>卷号 ${esc(paper.id)} · 共 ${paper.items.length} 题</small><p>姓名：____________　日期：____________</p><p class="instructions">先独立作答，保留第一次尝试。写出做法或判断依据；不会时可写下卡住的地方。${paper.curriculumId==='6a'?'题目取自六上增强版《一课一练》。':'题目取自两版《一课一练》，部分表述作简化。'}</p>
  ${paper.items.map((q,i) => `<article class="question"><h2>第 ${i+1} 题</h2><div class="source">${q.source.book === 'normal' ? '普通版' : '增强版'} 第${q.source.page}页 第${esc(q.source.number)}题</div><p class="prompt">${esc(q.prompt)}</p>${q.diagram ? `<img class="figure ${q.diagramWide ? 'wide' : ''}" src="${esc(q.diagram)}" alt="题目原图">` : ''}<div>我的做法或判断依据：</div><div class="space"></div><div class="status">作答前：□第一次见　□做过　□见过解法　□记不清　　□有把握　□不确定</div></article>`).join('')}</main></html>`;
}
