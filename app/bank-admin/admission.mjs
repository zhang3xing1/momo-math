import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { linkedQuestion } from '../flow-content.mjs';
import { safeImage } from '../public/flow-common.js';
import { figure } from '../public/flow-figures.js';
import { inventoryAvailability } from '../public/flow-inventory-status.js';

const paperRoles = new Set(['practice', 'test', 'diagnostic', 'delayed']);

function historicalAssignment(question, term, terms) {
  if (term !== '6a' && term !== '6b') return false;
  const method = terms[term].methods.find(record => record.id === question.methodId);
  const listed = field => Array.isArray(method?.[field]) && method[field].includes(question.id);
  if (question.role === 'teach') return listed('teach');
  if (question.role === 'diagnostic') return listed('initialCheck');
  return question.role === 'practice' && (listed('test') || listed('delayedCheck'));
}

function matchesImageType(type, bytes) {
  const header = bytes.toString('latin1', 0, 12);
  switch (type) {
    case 'png': return header.startsWith('\x89PNG\r\n\x1a\n') && bytes.length >= 33;
    case 'jpeg': return header.startsWith('\xff\xd8\xff');
    case 'gif': return /^GIF8[79]a/.test(header);
    case 'webp': return header.startsWith('RIFF') && header.endsWith('WEBP');
    case 'svg+xml': return /^\s*(?:<\?xml[^>]*>\s*)?<svg\b/.test(bytes.toString());
    default: return false;
  }
}

function diagramIssue(question, linked) {
  const { diagramSha256, prompt } = question;
  if (linked) {
    if (!safeImage(linked.diagram) || (diagramSha256 && !linked.diagram.startsWith('/assets/' + diagramSha256 + '.'))) {
      return '题图引用与原记录不符';
    }
    return null;
  }
  const { diagram } = question;
  if (diagram != null) {
    if (!safeImage(diagram) || !diagram.startsWith('data:image/')) return '题图不可用';
    const encoded = diagram.slice(diagram.indexOf(',') + 1);
    const bytes = Buffer.from(encoded, 'base64');
    if (!bytes.length || bytes.toString('base64') !== encoded) return '题图编码异常';
    if (!matchesImageType(diagram.slice('data:image/'.length, diagram.indexOf(';')), bytes)) return '题图格式异常';
    if (diagramSha256 && createHash('sha256').update(bytes).digest('hex') !== diagramSha256) return '题图校验不符';
  } else if (diagramSha256 || question.figureRefs?.length
    || question.diagramRole === 'given' || (!question.figure && /如图|见图|下图/.test(prompt))) {
    return '题面所需题图缺失，待复核';
  }
  if (question.figure && !figure(question.figure)) return '旧题示意图不可用';
  return null;
}

function assetReference(question) {
  const linked = linkedQuestion(question);
  if (linked || question.studentDiagramAsset == null) return linked;
  if (Object.getOwnPropertyDescriptor(question, 'diagram')?.get) return null;
  const file = question.studentDiagramAsset;
  if (typeof file !== 'string' || !/^[a-f0-9]{64}\.(png|jpg|svg|webp|gif)$/.test(file)) return null;
  const info = statSync(new URL('../public/assets/' + file, import.meta.url), { throwIfNoEntry: false });
  if (!info?.isFile() || !info.size) return null;
  return { ...question, diagram: '/assets/' + file };
}

function checkContent(question, term, terms, reasons) {
  const book = terms[term];
  if (book?.questions?.find(record => record.id === question.id) !== question) {
    reasons.add('当前题库未找到相同的原题记录，待复核');
    return false;
  }
  const linked = assetReference(question);
  if (!linked && (question.studentDiagramAsset != null || Object.getOwnPropertyDescriptor(question, 'diagram')?.get)) {
    reasons.add('题图来源无法核实，待复核');
    return false;
  }
  const issue = diagramIssue(question, linked);
  if (issue) reasons.add(issue);
  const catalogs = { ...terms, [term]: { ...book, questions: [linked ?? question] } };
  const admission = inventoryAvailability(question, term, catalogs);
  for (const { path, message } of admission.diagnostics) {
    reasons.add(path.endsWith('.externalDiagnostics') ? '外部审核未通过' : message);
  }
  if (admission.state === 'teacher-only') {
    reasons.add(admission.label);
    return !issue && question.role === 'teach';
  }
  return !issue && admission.state === 'admitted';
}

export function classifyQuestion(question, term, terms) {
  const { role, steps, verified = null, enabled = null, currentPhaseEnabled = null,
    publicationStatus = null, duplicateOf = null } = question;
  const quarantined = question.quarantined === true || publicationStatus === 'quarantined' || question.verificationStatus === 'quarantined'
    || question.verification?.status === 'quarantined';
  const phase = enabled === true && currentPhaseEnabled === true;
  const reasons = new Set();
  if (duplicateOf !== null) reasons.add('重复题，原题为 ' + duplicateOf);
  if (quarantined) reasons.add('题目已隔离');
  if (verified !== true) reasons.add(verified === null ? '核验状态未填' : '内容尚未核验通过');
  if (enabled === false) reasons.add('原题已禁用');

  let passed = false;
  try {
    passed = checkContent(question, term, terms, reasons);
  } catch {
    reasons.add('原题校验受阻，待复核');
  }
  const historical = publicationStatus === null && passed && historicalAssignment(question, term, terms);
  if (!publicationStatus) reasons.add(historical ? '发布状态未填，已通过六年级历史兼容校验' : '发布状态未填，待复核');
  else if (publicationStatus !== 'ready' && !quarantined) reasons.add('发布状态为 ' + publicationStatus);
  const candidate = (role === 'teach' || paperRoles.has(role)) && verified === true
    && (publicationStatus === 'ready' || historical) && duplicateOf === null && !quarantined;

  const completeSteps = Array.isArray(steps) && steps.length > 0
    && steps.every(step => typeof step === 'string' && step.trim());
  if (!completeSteps) reasons.add('解答步骤缺失');
  const blocked = question.publishable === false || question.formalEligible === false
    || question.eligibleForContentPool === false || question.publicationBlockers?.length > 0
    || question.blockingReasons?.length > 0;
  if (blocked) reasons.add('原题记录有发布阻碍，待复核');
  const invalidFlag = [currentPhaseEnabled, question.teacherOnly, question.notForUniqueChoiceScoring,
    question.independentAssessmentEligible, question.independentMethodCheckEligible,
    question.quarantined].some(value => value != null && typeof value !== 'boolean');
  if (invalidFlag) reasons.add('阶段、隔离或用途标记异常，待复核');
  const eligible = candidate && passed && completeSteps && !blocked && !invalidFlag && enabled !== false;
  if (enabled === null) reasons.add('原始启用状态未填');
  if (currentPhaseEnabled === null) reasons.add('当前阶段启用状态未填');
  else if (currentPhaseEnabled === false) reasons.add('当前阶段未启用');

  const independent = question.independentAssessmentEligible !== false && question.independentMethodCheckEligible !== false;
  if (eligible && role === 'diagnostic') reasons.add('诊断题仅供复习出卷');
  else if (eligible && role !== 'teach' && !independent) reasons.add('原题不支持独立检查，暂不出卷');
  const allowed = {
    family: eligible && role === 'practice',
    classroom: eligible && (role === 'teach' || role === 'practice'),
    paper: eligible && paperRoles.has(role) && (role === 'diagnostic' || independent),
  };
  return { verified, publicationStatus, enabled, currentPhaseEnabled, duplicateOf, quarantined,
    candidate, eligible, phase, reasons: [...reasons], allowed };
}
