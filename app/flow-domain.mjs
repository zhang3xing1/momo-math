import { loadFlowContent } from './flow-content.mjs';
import { visibleTerm } from './public/flow-contract.js';
export const content = loadFlowContent();
export const fail = (message, status = 400) => Object.assign(Error(message), { status });
export const scope = (term, year) => `${year}:${term}`;
export const labels = { check: '学完检查', retest: '补测', review: '复习' };
export function termFor(term) {
  if (typeof term !== 'string' || !Object.hasOwn(content.terms, term)) throw fail('请选择有效册别。');
  return content.terms[term];
}
export function openTerm(term) {
  const t = termFor(term);
  if (!visibleTerm(term, t)) throw fail('该册教学与出题暂不开放。', 409);
  return t;
}
export function yearFor(year) {
  if (typeof year !== 'string' || !/^20\d{2}$/.test(year)) throw fail('学年请填四位年份，如2026。');
  return year;
}
