import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkedQuestion, loadFlowContent } from '../flow-content.mjs';
import { classifyQuestion } from './admission.mjs';

const { terms } = loadFlowContent();
const closed = { family: false, classroom: false, paper: false };
const classroom = { ...closed, classroom: true };
const paper = { ...closed, paper: true };
const all = { family: true, classroom: true, paper: true };

function fixture(overrides = {}, methods = [{ id: 'main', chapter: 10 }]) {
  const question = {
    id: 'sample', role: 'practice', methodId: 'main', chapter: 10, level: 1,
    prompt: '计算 2+3。', answer: '5', steps: ['2+3=5。'],
    source: { kind: 'adapted', book: 'adapted', term: '7a' },
    verification: { status: 'verified-adapted', mathIndependent: true },
    verified: true, publicationStatus: 'ready', enabled: true, currentPhaseEnabled: true,
    ...overrides,
  };
  return classifyQuestion(question, '7a', { '7a': { methods, questions: [question] } });
}

function assertBlocked(result, reason) {
  assert.equal(result.eligible, false);
  assert.deepEqual(result.allowed, closed);
  assert.match(result.reasons.join(), reason);
}

test('六册全量按原始标记统计，受保护题没有可开启的渠道，七上跨章基线不变', () => {
  const route = new Set(terms['7a'].methods.filter(method => method.chapter === 10 && method.defaultInRoute)
    .map(method => method.id));
  const records = [];
  let total = 0;
  let practice = 0;
  for (const [term, book] of Object.entries(terms)) {
    for (const question of book.questions) {
      total++;
      if (question.role === 'practice') practice++;
      const result = classifyQuestion(question, term, terms);
      assert.equal(result.phase, question.enabled === true && question.currentPhaseEnabled === true, question.id);
      if (!result.eligible || question.enabled === false || question.duplicateOf || result.quarantined
        || question.verified !== true || ['test', 'delayed'].includes(question.role)) {
        assert.deepEqual(result.allowed, closed, question.id);
        assert.ok(result.reasons.length, question.id);
      }
      if (result.allowed.family) assert.equal(question.role, 'practice');
      if (result.allowed.classroom) assert.ok(['practice', 'teach'].includes(question.role));
      if (result.allowed.paper) assert.ok(!question.teacherOnly && !question.notForUniqueChoiceScoring);
      if (term === '7a' && question.role === 'practice' && route.has(question.methodId)) {
        records.push({ methodId: question.methodId, ...result });
      }
    }
  }
  assert.deepEqual([total, practice], [10030, 7616]);
  const counts = rows => [rows.length, ...['candidate', 'eligible', 'phase'].map(
    key => rows.filter(row => row[key]).length,
  )];
  assert.deepEqual(counts(records), [267, 216, 115, 27]);
  assert.deepEqual(counts(records.filter(row => row.methodId === '10-07')), [48, 43, 9, 2]);
});

test('六年级历史题保留空状态，修改旧题或伪造同册新题不得继承原准入', () => {
  for (const [term, id] of [['6a', 'U093-1'], ['6b', '01-p']]) {
    const book = terms[term];
    const original = book.questions.find(question => question.id === id);
    assert.equal(original.verification, undefined);
    const before = structuredClone(original);
    const result = classifyQuestion(original, term, terms);
    assert.deepEqual([result.publicationStatus, result.enabled, result.currentPhaseEnabled, result.phase],
      [null, null, null, false]);
    assert.deepEqual(result.allowed, all);
    assert.match(result.reasons.join(), /历史兼容/);
    assert.doesNotMatch(result.reasons.join(), /禁用/);
    assert.deepEqual(original, before);
    const changed = { ...original, prompt: '已改变题意' };
    const classify = question => classifyQuestion(question, term, { ...terms, [term]: { ...book, questions: [question] } });
    assertBlocked(classify(changed), /变更旧内容缺少独立核验/);
    assertBlocked(classifyQuestion(changed, term, terms), /原题记录/);
    const newer = book.questions.find(question => question.verification && question.role === 'practice');
    assert.equal(classify(newer).eligible, true);
    assertBlocked(classify({ ...newer, id: 'unassigned' }), /发布状态未填/);
  }
});

test('真实样本区分发布状态未填、部分启用、禁用、隔离、缺步骤与缺图', () => {
  const get = (term, id) => classifyQuestion(terms[term].questions.find(question => question.id === id), term, terms);
  assertBlocked(get('7a', '7a-normal-pdf15-q5'), /发布状态未填/);
  assertBlocked(get('7b', '7b-normal-pdf11-q11(2)'), /发布状态未填/);
  const partial = get('7a', '7a-enhanced-pdf10-q5');
  assert.deepEqual([partial.enabled, partial.currentPhaseEnabled, partial.phase, partial.eligible], [null, true, false, true]);
  assertBlocked(get('7a', '7a-normal-pdf15-q2'), /禁用/);
  assertBlocked(get('7a', '7a-enhanced-pdf13-q27-s2'), /隔离/);
  assertBlocked(get('8a', '8a-adapted-21-enhanced-vieta-absolute-root-cases-delayed'), /步骤缺失/);
  assertBlocked(get('8b', '8b-normal-pdf75-q12-s3'), /题图缺失/);
  assert.deepEqual(get('7a', '7a-normal-pdf7-q3').allowed, classroom);
  assert.deepEqual(get('6a', 'U007-11').allowed, paper);
});

test('课堂讲解、家庭练习和复习出卷按角色及用途分别限制', () => {
  assert.deepEqual(fixture().allowed, all);
  assert.deepEqual(fixture({ role: 'teach', teacherOnly: true }).allowed, classroom);
  assert.deepEqual(fixture({ role: 'diagnostic' }).allowed, paper);
  assert.deepEqual(fixture({ independentAssessmentEligible: false }).allowed, { ...all, paper: false });
  for (const role of ['delayed', 'test', 'unknown']) assertBlocked(fixture({ role }), /角色/);
  assertBlocked(fixture({ teacherOnly: true }), /仅教师/);
  assertBlocked(fixture({ notForUniqueChoiceScoring: true }), /不进入试卷/);
  assert.equal(fixture({ currentPhaseEnabled: false }).eligible, true);
  assert.equal(fixture({ currentPhaseEnabled: false }).phase, false);
});

test('双标记不能绕过原题核验、题面与先修检查，原因不泄漏审核路径', () => {
  for (const [overrides, reason] of [
    [{ duplicateOf: 'first' }, /重复题.*first/], [{ quarantined: true }, /隔离/],
    [{ verified: undefined }, /核验状态未填/], [{ verified: false }, /核验/],
    [{ verification: { status: 'verified-adapted', mathIndependent: false } }, /数学独立核验/],
    [{ prompt: ' ' }, /题文/], [{ answer: '' }, /答案/], [{ steps: ['答案', ''] }, /步骤/],
    [{ diagram: 'file:///tmp/picture' }, /题图/], [{ diagram: 'data:image/png;base64,?!' }, /题图/],
    [{ diagram: 'data:image/png;base64,aGVsbG8=' }, /题图格式/],
    [{ studentDiagramAsset: '0'.repeat(64) + '.png' }, /题图来源/],
    [{ publicationBlockers: ['review'] }, /发布阻碍/], [{ requiredMethods: ['6a:main'] }, /必要方法/],
    [{ externalDiagnostics: [{ message: '/Users/private/review.json' }] }, /外部审核/],
  ]) {
    const result = fixture(overrides);
    assertBlocked(result, reason);
    assert.equal(result.phase, true);
    assert.doesNotMatch(result.reasons.join(), /\/Users\/|file:\/\//);
  }
  assertBlocked(fixture({}, [{ id: 'main' }]), /方法章节/);
  assertBlocked(fixture({}, [{ id: 'main', chapter: 10, enabled: false }]), /方法暂不开放/);
  assertBlocked(fixture({}, [{ id: 'main', chapter: 10, prerequisites: ['main'] }]), /循环/);
});

test('索引期间不读取题图字节，无法核实的 getter 保持只读', () => {
  const question = terms['8b'].questions.find(record => record.enabled && Object.getOwnPropertyDescriptor(record, 'diagram')?.get);
  const file = linkedQuestion(question).diagram.slice('/assets/'.length);
  assert.equal(fixture({ studentDiagramAsset: file }).eligible, true);
  assertBlocked(fixture({ studentDiagramAsset: file, diagramSha256: 'bad' }), /题图引用/);
  let reads = 0;
  const getter = () => { reads++; throw new Error('不应读取图片'); };
  const descriptor = Object.getOwnPropertyDescriptor(question, 'diagram');
  try {
    Object.defineProperty(question, 'diagram', { get: getter });
    assert.equal(classifyQuestion(question, '8b', terms).eligible, true);
  } finally {
    Object.defineProperty(question, 'diagram', descriptor);
  }
  const untrusted = { id: 'untrusted', verified: true, role: 'practice', publicationStatus: 'ready' };
  Object.defineProperty(untrusted, 'diagram', { get: getter });
  assertBlocked(classifyQuestion(untrusted, '8b', { '8b': { questions: [untrusted] } }), /题图来源/);
  assert.equal(reads, 0);
});
