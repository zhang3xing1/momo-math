import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isAdapted, safeImage, source } from '../public/flow-common.js';
import { parseMethodReference, questionReferences } from '../public/flow-contract.js';
import { figure } from '../public/flow-figures.js';
import { classifyQuestion } from './admission.mjs';

const termIds = ['6a', '6b', '7a', '7b', '8a', '8b'];
const list = value => Array.isArray(value) ? value : [];
const isText = value => typeof value === 'string' && value.trim();

function readContent() {
  const readJson = file => JSON.parse(readFileSync(new URL('../' + file, import.meta.url), 'utf8'));
  const content = readJson('flow-content.json');
  for (const book of Object.values(content.terms)) {
    if (!book.questionFiles) continue;
    book.questions = book.questionFiles.flatMap(file => {
      if (!/^flow-books\/[78][ab]\/\d+\.json$/.test(file) || file.split('/')[1] !== book.id) {
        throw new Error('题库文件与册别不符');
      }
      return readJson(file);
    });
  }
  return content;
}

function sourceLabel(question) {
  const original = question.source;
  if (!original) return '来源缺失';
  if (isAdapted(question) && original.book === 'adapted' && original.originalBookLabel) {
    return source({ source: { ...original, book: original.originalBookLabel } });
  }
  const references = list(question.sourceBasis).filter(item => item?.source).map(item => source(item));
  if (isAdapted(question) && references.length) return '方法配套改编 · 方法参考：' + references.join('；');
  return source(question) || '来源缺失';
}

function tableText(table) {
  const headers = table?.headers ?? table?.columns;
  if (!Array.isArray(headers) || !Array.isArray(table.rows)) return '';
  return [headers, ...table.rows].filter(Array.isArray).map(row => row.join(' │ ')).join('\n');
}

function promptText({ prompt, options, studentContext, parentSharedPrompt, table, tables }) {
  const body = isText(prompt) ? prompt : '';
  const parts = [];
  if (isText(parentSharedPrompt) && !body.includes(parentSharedPrompt)) parts.push(parentSharedPrompt);
  if (isText(studentContext)) parts.push('前问：' + studentContext);
  parts.push(body, ...list(options).filter(option => isText(option) && !body.includes(option)));
  parts.push(...[table, ...list(tables)].map(tableText));
  return parts.filter(Boolean).join('\n');
}

function assetDiagram(file) {
  if (typeof file !== 'string') return null;
  const match = /^([a-f0-9]{64})\.(png|jpg|svg|webp|gif)$/.exec(file);
  if (!match) return null;
  const bytes = readFileSync(new URL('../public/assets/' + file, import.meta.url));
  if (!bytes.length || createHash('sha256').update(bytes).digest('hex') !== match[1]) return null;
  const type = { jpg: 'jpeg', svg: 'svg+xml' }[match[2]] ?? match[2];
  return 'data:image/' + type + ';base64,' + bytes.toString('base64');
}

function readDiagram(question) {
  if (question.studentDiagramAsset) return assetDiagram(question.studentDiagramAsset);
  const diagram = question.diagram;
  if (diagram != null) {
    if (!safeImage(diagram) || !diagram.startsWith('data:image/')) return null;
    const encoded = diagram.slice(diagram.indexOf(',') + 1);
    if (!encoded || Buffer.from(encoded, 'base64').toString('base64') !== encoded) return null;
    return diagram;
  }
  const svg = figure(question.figure).match(/<svg .*<\/svg>/)?.[0];
  if (!svg) return null;
  const image = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  return 'data:image/svg+xml;base64,' + Buffer.from(image).toString('base64');
}

function catalogQuestion(question, term, terms, methodChapters) {
  const { id, methodId, role, level, studentDiagramAsset } = question;
  const primary = parseMethodReference(methodId, term);
  const methodChapter = methodChapters.get(primary.term + ':' + primary.id) ?? null;
  const methodIds = new Set([methodId, ...list(question.methodIds)].filter(isText));
  const requiredMethods = questionReferences(question, term).filter(ref => !ref.unresolved)
    .map(({ term, id }) => ({ term, id }));
  const descriptor = Object.getOwnPropertyDescriptor(question, 'diagram');
  const hasDiagram = Boolean(descriptor?.get || descriptor?.value || studentDiagramAsset || question.figure);
  const steps = list(question.steps).filter(step => typeof step === 'string');
  const teacherTable = tableText(question.teacherTable);
  if (teacherTable) steps.push('教师完成表：\n' + teacherTable);
  const row = {
    id, term, chapter: question.chapter ?? methodChapter, role, level, methodId, methodChapter,
    methodIds: [...methodIds], requiredMethods, hasDiagram,
    prompt: promptText(question), answer: typeof question.answer === 'string' ? question.answer : '',
    steps, source: sourceLabel(question), ...classifyQuestion(question, term, terms),
  };
  return Object.defineProperty(row, 'diagram', {
    configurable: true,
    get() {
      if (!hasDiagram) return null;
      let image;
      try {
        image = readDiagram(question);
      } catch {
        image = null;
      }
      if (!image) {
        row.eligible = false;
        row.allowed = { family: false, classroom: false, paper: false };
        if (!row.reasons.includes('题图不可用')) row.reasons.push('题图不可用');
      }
      return image;
    },
  });
}

export function loadCatalog({ version, terms } = readContent()) {
  const books = termIds.filter(term => terms[term]);
  const catalog = { version, terms: [], chapters: [], methods: [], questions: [] };
  const methodChapters = new Map();
  for (const term of books) {
    const book = terms[term];
    catalog.terms.push({ id: term, title: book.title ?? term });
    for (const { id, title } of book.chapters ?? []) catalog.chapters.push({ term, id, title });
    for (const { id, title, chapter, defaultInRoute } of book.methods) {
      const key = term + ':' + id;
      if (methodChapters.has(key)) throw new Error('方法 ID 重复：' + key);
      methodChapters.set(key, chapter);
      catalog.methods.push({ term, id, chapter, title, defaultInRoute: defaultInRoute === true });
    }
  }
  const ids = new Set();
  for (const term of books) {
    for (const question of terms[term].questions) {
      if (!isText(question.id)) throw new Error('题号缺失：' + term);
      if (ids.has(question.id)) throw new Error('题号重复：' + question.id);
      ids.add(question.id);
      catalog.questions.push(catalogQuestion(question, term, terms, methodChapters));
    }
  }
  return catalog;
}
