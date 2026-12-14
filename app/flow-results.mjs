import { content, termFor, yearFor, fail } from './flow-domain.mjs';
import { profileQuestionKeys } from './public/flow-selection.js';
export function strategy(profile, term, year) {
  yearFor(year);
  const terms = term === 'all' ? Object.keys(content.terms) : [term];
  terms.forEach(termFor);
  const belongs = (q, p) => terms.includes(q.source?.term || p.options.term);
  const papers = profile.papers.filter((p) => p.options.year === year && p.items.some((q) => belongs(q, p))),
    records = [];
  for (const p of papers)
    for (const q of p.items) {
      if (belongs(q, p)) {
        const result = profile.results?.[p.id]?.entries?.[q.id];
        records.push({ q, paper: p.id, term: q.source?.term || p.options.term, result });
      }
    }
  const identities = profileQuestionKeys(content.terms, profile);
  const independent = (r) => identities.get(r.q.id) || r.q.sourceKey;
  const totals = (rows) => {
    const marked = rows.filter((r) => r.result?.status);
    return {
      total: rows.length,
      recorded: marked.length,
      unrecorded: rows.length - marked.length,
      correct: marked.filter((r) => r.result.status === 'correct').length,
      partial: marked.filter((r) => r.result.status === 'partial').length,
      wrong: marked.filter((r) => r.result.status === 'wrong').length,
      distinctQuestions: new Set(marked.map(independent)).size,
    };
  };
  const savedMethods = (term) => [
    ...new Map(
      [
        ...content.terms[term].methods,
        ...records
          .filter((r) => r.term === term)
          .map(
            (r) =>
              r.q.methodSnapshot || {
                id: r.q.methodId,
                title: r.q.methodTitle || r.q.methodId,
                chapter: r.q.chapter,
              },
          ),
      ].map((m) => [m.id, m]),
    ).values(),
  ];
  const methods = terms.flatMap((term) =>
    savedMethods(term)
      .filter((m) => records.some((r) => r.term === term && (r.q.methodIds || [r.q.methodId]).includes(m.id)))
      .map((m) => {
        const rows = records.filter(
            (r) => r.term === term && (r.q.methodIds || [r.q.methodId]).includes(m.id),
          ),
          marked = rows.filter((r) => r.result?.status),
          unique = new Map();
        for (const r of marked) unique.set(independent(r), r);
        const concerns = [...unique.values()].filter(
            (r) => r.result.status !== 'correct' && r.q.methodId === m.id,
          ),
          evidence = concerns.filter((r) => r.result.evidence?.trim());
        const teachingDiscussion = evidence.length >= 2;
        return {
          id: m.id,
          title: m.title,
          term,
          chapter: m.chapter,
          ...totals(rows),
          teachingDiscussion,
          evidence: evidence.map((r) => ({ paperId: r.paper, questionId: r.q.id, text: r.result.evidence })),
          suggestion: !marked.length
            ? '尚未录入，暂不调整策略。'
            : teachingDiscussion
              ? '至少两道不同题有具体错因记录：先讨论是否同一思考步骤反复受阻，再决定是否补讲本方法。'
              : concerns.length
                ? '先选本方法的新练习复核；记录卡住步骤，暂不据单题补教。'
                : '安排隔次复习或近迁移练习；本次结果不自动等于掌握。',
        };
      }),
  );
  const chapters = terms.flatMap((term) =>
    content.terms[term].chapters.map((c) => ({
      id: c.id,
      title: c.title,
      term,
      ...totals(
        records.filter(
          (r) =>
            r.term === term &&
            (r.q.methodSnapshot?.chapter ??
              r.q.chapter ??
              content.terms[term].methods.find((m) => m.id === r.q.methodId)?.chapter) === c.id,
        ),
      ),
    })),
  );
  return {
    term,
    year,
    papers: papers.length,
    ...totals(records),
    methods,
    chapters,
    note: '先整理纸卷结果，再讨论出题策略。未录入不算错；综合题的总结果不能定位到每个关联方法；重复题不增加独立题目的证据数量。',
    delivery: '结果保存在本服务器；尚未配置 Grok 教学评估自动投递。',
  };
}
export function reviseResult(p, paperId, input) {
  const paper = p.papers.find((x) => x.id === paperId);
  if (!paper) throw fail('试卷不存在。', 404);
  const prior = p.results[paperId] || { revision: 0, entries: {}, history: [] };
  if (prior.revision !== input.revision) throw fail('此卷结果已更新，请刷新后核对再保存。', 409);
  if (!input.entries || typeof input.entries !== 'object' || Array.isArray(input.entries))
    throw fail('结果格式无效。');
  const entries = { ...prior.entries };
  for (const [qid, r] of Object.entries(input.entries)) {
    if (
      !paper.items.some((q) => q.id === qid) ||
      !r ||
      !['', 'correct', 'partial', 'wrong'].includes(r.status) ||
      typeof r.evidence !== 'string' ||
      r.evidence.length > 500
    )
      throw fail('请使用对、部分对、错或未录入，错因限500字。');
    const observation = {};
    for (const field of ['methodSelection', 'execution', 'explanation'])
      if (r[field] !== undefined) {
        if (!['unobserved', 'independent', 'prompted', 'unable'].includes(r[field]))
          throw fail('方法观察记录无效。');
        observation[field] = r[field];
      }
    if (r.support !== undefined) {
      if (!['none', 'question', 'hint', 'steps', 'answer'].includes(r.support)) throw fail('提示程度无效。');
      observation.support = r.support;
    }
    if (r.status) entries[qid] = { status: r.status, evidence: r.evidence.trim(), ...observation };
    else delete entries[qid];
  }
  if (prior.history.length >= 100) throw fail('该卷修改记录已达100次，请导出归档。', 409);
  const result = {
    revision: prior.revision + 1,
    entries,
    history: [...prior.history, { at: new Date().toISOString(), before: prior.entries, after: entries }],
  };
  p.results[paperId] = result;
  p.revision++;
  return result;
}
