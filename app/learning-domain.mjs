import { content, fail, scope } from './flow-domain.mjs';
import { safeImage } from './public/flow-common.js';
import { isMethodTaught, parseMethodReference, visibleTerm } from './public/flow-contract.js';
import { independentQuestionKeys, questionReadinessDiagnostics } from './public/flow-selection.js';
import { teachingChapters } from './public/flow-route.js';

const { terms } = content;
const questions = new Map(Object.values(terms).flatMap(book => book.questions.map(question => [question.id, question])));
const methods = new Map(Object.entries(terms).flatMap(([term, book]) =>
  book.methods.map(method => [`${term}:${method.id}`, method])));
const combined = 'learning';
const chapterOrder = new Map(teachingChapters(content).map((chapter, index) =>
  [`${chapter.term}:${chapter.chapter}`, { ...chapter, index }]));

function teachingHistory(profile) {
  const taught = {}, taughtRevisions = {};
  for (const [key, ids] of Object.entries(profile.taught ?? {})) {
    const match = /^(20\d\d):([6-8][ab])$/.exec(key);
    if (!match || !Array.isArray(ids)) continue;
    const [, year, term] = match;
    const target = scope(term, combined);
    for (const id of ids) {
      const method = methods.get(`${term}:${id}`);
      if (!method || method.enabled === false || !isMethodTaught(terms, term, method, profile, year)) continue;
      const selected = taught[target] ??= [];
      if (selected.includes(id)) continue;
      selected.push(id);
      (taughtRevisions[target] ??= {})[id] = profile.taughtRevisions?.[key]?.[id];
    }
  }
  return { taught, taughtRevisions };
}

function ready(row, history, channel) {
  const raw = questions.get(row.id);
  return row.eligible === true && row.allowed?.[channel] === true && row.enabled !== false &&
    raw?.source?.term === row.term && raw.sourceKey && raw.enabled !== false && raw.role === row.role &&
    raw.methodId === row.methodId && visibleTerm(row.term, terms[row.term]) &&
    questionReadinessDiagnostics(raw, terms, row.term, history, combined).length === 0;
}

function learningScope(profile, bank) {
  const history = teachingHistory(profile);
  const { catalog } = bank;
  const { items } = bank.read();
  const chapters = new Map(catalog.chapters.map(chapter => [`${chapter.term}:${chapter.id}`, chapter.title]));
  const groups = new Map(), available = new Map();
  for (const { term, id, title, chapter } of catalog.methods) {
    const key = `${term}:${id}`;
    const method = methods.get(key);
    if (!method || !visibleTerm(term, terms[term])) continue;
    groups.set(key, {
      term, id, title, chapter, chapterTitle: chapters.get(`${term}:${chapter}`) ?? `第${chapter}章`,
      inTeachingRoute: chapterOrder.get(`${term}:${chapter}`)?.inTeachingRoute === true,
      extension: method.defaultInRoute === false,
      taught: isMethodTaught(terms, term, method, history, combined), questions: [],
    });
  }
  for (const row of catalog.questions) {
    const { id, term, methodId } = row;
    if (row.role !== 'practice' || items[id]?.family !== true) continue;
    const primary = parseMethodReference(methodId, term);
    const group = groups.get(`${primary.term}:${primary.id}`);
    if (!group?.taught || !ready(row, history, 'family')) continue;
    const saved = profile.learning?.items?.[id];
    const progress = { id, status: saved?.status ?? 'new', breakthrough: saved?.breakthrough === true };
    group.questions.push(progress);
    available.set(id, { row, group, progress });
  }
  const { name, revision, learning } = profile;
  const lastId = available.has(learning?.lastId) ? learning.lastId : null;
  const medals = (learning?.medals ?? []).map(({ term, chapter, earnedAt }) => ({ term, chapter, earnedAt }));
  const orderedMethods = [...groups.values()].sort((left, right) =>
    (chapterOrder.get(`${left.term}:${left.chapter}`)?.index ?? Infinity) -
    (chapterOrder.get(`${right.term}:${right.chapter}`)?.index ?? Infinity));
  return { map: { name, revision, lastId, medals, methods: orderedMethods }, available, history };
}

export function learningMap(profile, bank) {
  return learningScope(profile, bank).map;
}

function solution(row) {
  const { prompt, steps, answer, diagram = null } = row;
  if (!row.eligible || (row.hasDiagram && !diagram) ||
      (diagram !== null && (!safeImage(diagram) || !diagram.startsWith('data:image/')))) return null;
  return { prompt, steps: [...steps], answer, diagram };
}

function hintFor(raw, method) {
  const hint = raw.hint?.trim();
  if (hint && hint !== raw.answer.trim() && !raw.steps.some(step => step.trim() === hint)) return hint;
  return method.guide?.principle?.trim() || method.concept?.trim() || `试着用「${method.title}」，先写出已知条件和要求的量。`;
}

function similarExample(profile, catalog, current, method, context) {
  const { group, row } = current;
  const lessons = method.lessonQuestionIds ?? method.teach ?? [];
  const excluded = new Set(profile.bankPolicy?.classroomOff ?? []);
  const candidates = catalog.questions.filter(candidate =>
    candidate.role === 'teach' && candidate.term === group.term && candidate.methodId === group.id &&
    lessons.includes(candidate.id) && !excluded.has(candidate.id) && ready(candidate, context.history, 'classroom'));
  for (const other of group.questions) {
    if (other.id !== row.id && other.status === 'learned') candidates.push(context.available.get(other.id).row);
  }
  for (const candidate of candidates) {
    const identities = independentQuestionKeys([questions.get(row.id), questions.get(candidate.id)]);
    if (identities.get(row.id) === identities.get(candidate.id) || candidate.prompt === row.prompt) continue;
    const example = solution(candidate);
    if (example) return { raw: questions.get(candidate.id), example };
  }
  return null;
}

const identityFields = [
  'id', 'stableId', 'sourceKey', 'familyId', 'sourceIdentity', 'exposureGroup', 'parentId', 'parentQuestionKey',
  'sourceQuestionId', 'sourceAliases', 'confirmedSameSourceGroups', 'aliases', 'sameAs', 'duplicateOf', 'canonicalId',
  'originId', 'crossPageOf', 'adaptedFrom', 'adaptation', 'relations',
];

function recordExposure(profile, raw) {
  const exposures = profile.exposures ??= [];
  const keys = [raw.sourceKey];
  if (raw.exposureGroup) keys.push('group:' + raw.exposureGroup);
  for (const sourceKey of keys) {
    let record = exposures.find(event => event.sourceKey === sourceKey);
    if (!record) {
      record = { sourceKey, term: raw.source.term, kind: 'question' };
      exposures.push(record);
    }
    if (sourceKey === raw.sourceKey && !record.question) {
      record.question = Object.fromEntries(identityFields.filter(key => raw[key] != null).map(key => [key, raw[key]]));
    }
  }
}

function chapterMedal(map, { term, chapter }) {
  const sameChapter = item => item.term === term && item.chapter === chapter;
  if (map.medals.some(sameChapter)) return;
  const practice = map.methods.filter(sameChapter).flatMap(method => method.questions);
  if (practice.length && practice.every(question => question.status === 'learned')) {
    return { term, chapter, earnedAt: new Date().toISOString() };
  }
}

export function learningAction(profile, bank, command) {
  const { id, action, revision } = command ?? {};
  if (typeof id !== 'string' || !id.trim() || !['open', 'leave', 'learn'].includes(action) ||
      !Number.isSafeInteger(revision) || revision < 0 || revision === Number.MAX_SAFE_INTEGER ||
      Object.keys(command).some(key => !['id', 'action', 'revision'].includes(key))) throw fail('学习操作无效。');
  if (revision !== profile.revision) throw fail('档案已更新，请刷新学习地图再试。', 409);
  const context = learningScope(profile, bank);
  const current = context.available.get(id);
  const detail = current && solution(current.row);
  if (!detail) throw fail('这道题暂时不能练习，请返回学习地图。', 409);
  const { group, progress } = current;
  const raw = questions.get(id);
  const method = methods.get(`${group.term}:${group.id}`);
  const similar = similarExample(profile, bank.catalog, current, method, context);
  const question = { id, ...detail, hint: hintFor(raw, method), example: similar?.example ?? null };

  const newlyLearned = action === 'learn' && progress.status !== 'learned';
  const breakthrough = newlyLearned && progress.status === 'retry' && !progress.breakthrough;
  if (action === 'leave') progress.status = 'retry';
  if (action === 'learn') progress.status = 'learned';
  if (breakthrough) progress.breakthrough = true;
  const learning = profile.learning ??= {};
  learning.lastId = id;
  learning.items ??= {};
  learning.items[id] = { status: progress.status, breakthrough: progress.breakthrough };
  const newMedal = newlyLearned && chapterMedal(context.map, group);
  if (newMedal) {
    (learning.medals ??= []).push(newMedal);
    context.map.medals.push(newMedal);
  }
  recordExposure(profile, raw);
  if (similar) recordExposure(profile, similar.raw);
  profile.revision++;
  context.map.revision = profile.revision;
  context.map.lastId = id;
  return { map: context.map, question, breakthrough, ...(newMedal && { newMedal }) };
}
