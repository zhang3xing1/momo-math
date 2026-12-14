import crypto from 'node:crypto';
import { freezeQuestion } from './flow-snapshot.mjs';
import { content, fail, scope, labels, termFor, openTerm, yearFor } from './flow-domain.mjs';
import {
  resolveScope,
  selectionPreview,
  normalizeQuotaOptions,
  quotaPreview,
  profileQuestionKeys,
} from './public/flow-selection.js';
export function normalizeOptions(input) {
  if (input && Object.hasOwn(input, 'quotaRows')) return normalizeQuotaOptions(content.terms, input);
  const t = openTerm(input.term);
  yearFor(input.year);
  if (!Object.hasOwn(labels, input.purpose)) throw fail('请选择学完检查、补测或复习。');
  if (![6, 8, 10, 12].includes(input.count)) throw fail('题量请选择6、8、10或12。');
  if (![1, 2, 3, 4].includes(input.maxLevel)) throw fail('难度范围无效。');
  if (input.checkStage !== undefined && !['immediate', 'delayed', 'any'].includes(input.checkStage))
    throw fail('检查阶段无效。');
  if (!Array.isArray(input.methodIds) || input.methodIds.some((id) => !t.methods.some((m) => m.id === id)))
    throw fail('方法列表无效。');
  if (input.chapterIds !== undefined && !Array.isArray(input.chapterIds)) throw fail('章节范围无效。');
  const options = {
    term: input.term,
    year: input.year,
    purpose: input.purpose,
    count: input.count,
    maxLevel: input.maxLevel,
    methodIds: t.methods.map((m) => m.id).filter((id) => input.methodIds.includes(id)),
    selectionMode: input.selectionMode || 'methods',
    chapterIds: [...new Set(input.chapterIds || [])],
    taughtOnly: input.taughtOnly !== false,
  };
  if (input.checkStage !== undefined) options.checkStage = input.checkStage;

  resolveScope(t, options, []);
  return options;
}
function buildQuotaPaper(input, profile) {
  const preview = quotaPreview(content.terms, input, profile),
    options = preview.options;
  if (!preview.canGenerate) throw fail(preview.blockers.join(' '), 409);
  const selected = preview.selected.map((q) => freezeQuestion(q, content.terms));
  if (options.order === 'shuffle')
    for (let i = selected.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [selected[i], selected[j]] = [selected[j], selected[i]];
    }
  else
    selected.sort(
      (a, b) => a.level - b.level || a.quotaRowIndex - b.quotaRowIndex || a.id.localeCompare(b.id),
    );
  const coverage = preview.rows.flatMap((row) =>
    row.methods.map((m) => ({
      ...m,
      term: row.term,
      quotaRowIndex: row.index,
      count: selected.filter((q) => q.quotaRowIndex === row.index && q.methodId === m.id).length,
      available: row.eligible.filter((q) => q.methodId === m.id).length,
    })),
  );
  const warnings = preview.rows.flatMap((r) => r.warnings.map((w) => `第${r.index + 1}行：${w}`));
  if (coverage.some((m) => !m.count))
    warnings.push(
      `有${coverage.filter((m) => !m.count).length}个所选方法本卷未抽到题；组内已尽量覆盖不同方法。`,
    );
  if (
    preview.rows.some((r) =>
      r.methodIds.some((id) => !(profile.taught?.[scope(r.term, options.year)] || []).includes(id)),
    )
  )
    warnings.push('本次包含尚未标记已讲完的方法；必要的先修校验仍已执行。');
  if (selected.some((q) => q.source.kind === 'adapted')) warnings.push('含明确标注来源的配套改编练习。');
  return {
    id: 'F-' + crypto.randomBytes(8).toString('hex'),
    createdAt: new Date().toISOString(),
    contentVersion: content.version,
    snapshotVersion: 2,
    studentPresentationVersion: 2,
    rulesVersion: 'mixed-quota-5',
    options,
    scopeTitle: preview.title,
    purposeTitle: labels[options.purpose],
    items: selected,
    coverage,
    warnings,
    quotaSummary: preview.rows.map(({ index, term, chapterIds, version, count, allocated, methodIds }) => ({
      index,
      term,
      chapterIds,
      version,
      count,
      allocated,
      methodIds,
    })),
  };
}
export function buildPaper(input, profile) {
  if (input && Object.hasOwn(input, 'quotaRows')) return buildQuotaPaper(input, profile);
  const options = normalizeOptions(input),
    t = termFor(options.term),
    taught = profile.taught[scope(options.term, options.year)] || [];
  const preview = selectionPreview(t, options, profile, content.terms),
    { ids, targets } = preview;
  if (preview.blockers.length) throw fail(preview.blockers.join(' '), 409);
  const eligible = preview.eligible;
  if (!eligible.length)
    throw fail(
      options.purpose === 'review'
        ? '所选方法或难度下没有已核验题目。'
        : '所选方法或难度下没有新题（或尚无核验题）。可改选复习、提高难度范围或换一组方法。',
      409,
    );
  const buckets = new Map(
    targets.map((m) => [
      m.id,
      eligible
        .filter((q) => q.methodId === m.id)
        .sort(
          (a, b) =>
            (options.purpose === 'review'
              ? 0
              : Number(a.role !== 'practice') - Number(b.role !== 'practice')) ||
            a.level - b.level ||
            a.id.localeCompare(b.id),
        ),
    ]),
  );
  const selected = [],
    counts = new Map(),
    keys = new Set(),
    identities = profileQuestionKeys(content.terms, profile);
  while (selected.length < options.count) {
    const candidates = targets
      .map((m) => ({ m, q: buckets.get(m.id).find((q) => !keys.has(identities.get(q.id))) }))
      .filter((x) => x.q);
    if (!candidates.length) break;
    candidates.sort(
      (a, b) =>
        (counts.get(a.m.id) || 0) - (counts.get(b.m.id) || 0) ||
        (options.purpose === 'review'
          ? 0
          : Number(a.q.role !== 'practice') - Number(b.q.role !== 'practice')) ||
        a.q.level - b.q.level ||
        a.m.routePosition - b.m.routePosition,
    );
    const { q, m } = candidates[0];
    selected.push(freezeQuestion(q, content.terms));
    keys.add(identities.get(q.id));
    counts.set(m.id, (counts.get(m.id) || 0) + 1);
  }
  selected.sort(
    (a, b) =>
      a.level - b.level ||
      targets.findIndex((m) => m.id === a.methodId) - targets.findIndex((m) => m.id === b.methodId),
  );
  const warnings = [];
  if (selected.length < options.count)
    throw fail(
      `库存不足：计划${options.count}题，去重后仅${selected.length}题。不会生成短卷或跨方法补题。`,
      409,
    );
  const coverage = targets.map((m) => ({
    id: m.id,
    title: m.title,
    count: counts.get(m.id) || 0,
    available: eligible.filter((q) => q.methodId === m.id).length,
  }));
  if (coverage.some((m) => !m.count))
    warnings.push(`有${coverage.filter((m) => !m.count).length}个所选方法未抽到题，请查看方法覆盖。`);
  if (ids.some((id) => !taught.includes(id)))
    warnings.push('当前范围包含尚未标记已讲完的方法，已按本次选择的范围出题。');
  if (selected.some((q) => q.source.kind === 'adapted'))
    warnings.push('含按原题方法改编的配套练习，来源已单独标注。');
  return {
    id: 'F-' + crypto.randomBytes(8).toString('hex'),
    createdAt: new Date().toISOString(),
    contentVersion: content.version,
    snapshotVersion: 2,
    studentPresentationVersion: 2,
    rulesVersion: 'method-scope-4',
    options: { ...options, resolvedMethodIds: ids },
    scopeTitle: preview.title,
    purposeTitle: labels[options.purpose],
    items: selected,
    coverage,
    warnings,
  };
}
// Mutate only the freshly loaded profile. The HTTP adapter commits once on creation.
export function issuePaper(p, input) {
  if (typeof input.requestId !== 'string' || !/^[\w-]{1,80}$/.test(input.requestId))
    throw fail('组卷请求编号无效。');
  const fingerprint = JSON.stringify(normalizeOptions(input));
  const prev = Object.hasOwn(p.requests, input.requestId) ? p.requests[input.requestId] : null;
  if (prev) {
    let compatible = prev.fingerprint === fingerprint;
    // Prior quota requests had no checkStage field. An unchanged retry of that
    // request must still return its saved snapshot, not rebuild or reject it.
    if (!compatible && input.checkStage === undefined && Object.hasOwn(input, 'quotaRows')) {
      const old = JSON.parse(prev.fingerprint),
        current = JSON.parse(fingerprint);
      if (!Object.hasOwn(old, 'checkStage')) {
        delete current.checkStage;
        compatible = JSON.stringify(old) === JSON.stringify(current);
      }
    }
    if (!compatible) throw fail('同一组卷请求已使用其他选项，请重新组卷。', 409);
    return { created: false, paper: p.papers.find((x) => x.id === prev.id) };
  }
  if (p.papers.length >= 500) throw fail('本档案已保存500份试卷，请导出后另建档案。', 409);
  const paper = buildPaper(input, p);
  p.papers.push(paper);
  p.requests = { ...p.requests, [input.requestId]: { id: paper.id, fingerprint } };
  p.revision++;
  return { created: true, paper };
}
