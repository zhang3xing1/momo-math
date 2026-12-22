import { linkedQuestion } from './flow-content.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { inventoryPageView } from './public/flow-inventory-status.js';
import { visibleTerm, isBaselineQuestion } from './public/flow-contract.js';
import { teachingChapters } from './public/flow-route.js';
import { selectionPreview, quotaPreview, independentQuestionKeys } from './public/flow-selection.js';
import { profileStore } from './flow-store.mjs';
import { dungeonView, dungeonAction } from './dungeon-domain.mjs';
import { content, fail, scope, termFor, openTerm, yearFor } from './flow-domain.mjs';
import { normalizeOptions, issuePaper } from './flow-papers.mjs';
import { strategy, reviseResult } from './flow-results.mjs';
import { studentView } from './flow-student.mjs';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
const compressCatalog = promisify(gzip);
const compressedCatalogs = new Map();
// Catalog navigation may use the same content-addressed student image that is
// embedded in the canonical record. Saved papers keep their original snapshot.
function catalogPayload(term, bank, linked) {
  const payload = { version: content.version, ...bank };
  if (!linked) return payload;
  const mimeExt = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/svg+xml': '.svg',
    'image/webp': '.webp',
    'image/gif': '.gif',
  };
  payload.questions = bank.questions.map((question) => {
    if (question.baselineSourceRecord || ['6a', '6b'].includes(term) || isBaselineQuestion(question, term))
      return question;
    const asset = linkedQuestion(question);
    if (asset) return asset;
    if (typeof question.diagram !== 'string' || !question.diagram.startsWith('data:')) return question;
    const [header, body] = question.diagram.split(',', 2),
      ext = mimeExt[header.slice(5, -7)];
    if (!ext || !body) return question;
    const name = crypto.createHash('sha256').update(Buffer.from(body, 'base64')).digest('hex') + ext;
    return fs.existsSync(new URL('./public/assets/' + name, import.meta.url))
      ? { ...question, diagram: '/assets/' + name }
      : question;
  });
  return payload;
}
const inventory = JSON.parse(fs.readFileSync(new URL('./flow-inventory.json', import.meta.url), 'utf8'));
function learnerKey(profile) {
  return crypto.createHmac('sha256', profile.key).update(`momo-flow:learn:v1:${profile.id}`).digest('hex');
}
function authorize(req, profile, action) {
  const header = req.headers.authorization || '';
  const token = Buffer.from(header.replace(/^Bearer /, ''));
  const matches = (key) => {
    if (typeof key !== 'string' || !key) return false;
    const expected = Buffer.from(key);
    return token.length === expected.length && crypto.timingSafeEqual(token, expected);
  };
  if (matches(profile.key)) return 'teacher';
  if (action === 'learn' || action === 'dungeon') {
    if (header.startsWith('Bearer ') && profile.key && matches(learnerKey(profile))) return 'learner';
    throw fail('需要该档案的学习入口。', 401);
  }
  throw fail('需要该学习档案的教师入口。', 401);
}
const defaultBankPolicy = () => ({ paperOff: [], classroomOff: [] });
export function createFlow({ dataDir, body, json }) {
  const { read, save, remove, readRoom } = profileStore(dataDir);
  const view = (p) => {
    const { key, learnerKey, bankPolicy = defaultBankPolicy(), ...rest } = p;
    return { ...rest, bankPolicy };
  };
  return async (req, res, url) => {
    const pathname = url.pathname;
    if (!pathname.startsWith('/api/flow/')) return false;
    if (pathname === '/api/flow/terms' && req.method === 'GET') {
      json(res, 200, {
        terms: Object.values(content.terms)
          .filter((t) => visibleTerm(t.id, t))
          .map(({ id, title }) => ({ id, title })),
        route: teachingChapters(content).filter(chapter => chapter.inTeachingRoute)
          .map(({ inTeachingRoute, ...chapter }) => chapter),
        deferredTerms: ['9a', '9b'],
      });
      return true;
    }
    if (pathname === '/api/flow/catalog' && req.method === 'GET') {
      const term = url.searchParams.get('term') || '6a',
        bank = openTerm(term),
        linked = url.searchParams.get('assets') === 'linked',
        cacheKey = term + ':' + linked;
      res.setHeader('Vary', 'Accept-Encoding');
      if (/(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding'] || '')) {
        if (!compressedCatalogs.has(cacheKey)) {
          const pending = compressCatalog(JSON.stringify(catalogPayload(term, bank, linked)), { level: 2 });
          compressedCatalogs.set(cacheKey, pending);
          pending.catch(() => compressedCatalogs.delete(cacheKey));
        }
        const data = await compressedCatalogs.get(cacheKey);
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Encoding': 'gzip',
          'Content-Length': data.length,
        });
        res.end(data);
      } else json(res, 200, catalogPayload(term, bank, linked));
      return true;
    }
    if (pathname === '/api/flow/six-bank' && req.method === 'GET') {
      const cards = [];
      for (const {book, pdf, sectionTitle, sourceExercises} of inventory.pages) {
        if (!sourceExercises || !book.startsWith('6')) continue;
        const section = inventory.books.find(b => b.id === book).sections.find(s => s.title === sectionTitle);
        for (const row of sourceExercises) {
          if (row.pdfPages[0] === pdf) cards.push({book, sectionTitle, chapter: section.chapter, ...row});
        }
      }
      json(res, 200, cards);
      return true;
    }
    if (pathname === '/api/flow/inventory' && req.method === 'GET') {
      const book = url.searchParams.get('book'),
        page = Number(url.searchParams.get('page'));
      if (book && page) {
        const p = inventory.pages.find((p) => p.book === book && p.pdf === page);
        if (!p) throw fail('该页不在习题范围。', 404);
        json(res, 200, inventoryPageView(p, content.terms));
      } else
        json(res, 200, {
          version: inventory.version,
          status: inventory.status,
          books: inventory.books,
          pages: inventory.pages.map(({ text, candidates, sourceExercises, ...p }) => ({
            ...p,
            candidateCount: candidates.length,
          })),
        });
      return true;
    }
    if (pathname === '/api/flow/profiles' && req.method === 'POST') {
      const input = await body(req);
      if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 40)
        throw fail('请填写40字以内的档案称呼。');
      const p = {
        id: 'FLOW-' + crypto.randomBytes(8).toString('hex'),
        key: crypto.randomBytes(24).toString('hex'),
        name: input.name.trim(),
        revision: 1,
        createdAt: new Date().toISOString(),
        taught: {},
        bankPolicy: defaultBankPolicy(),
        papers: [],
        results: {},
        requests: {},
        imports: [],
        templates: [],
      };
      save(p);
      json(res, 201, { id: p.id, key: p.key, profile: view(p) });
      return true;
    }
    const match = pathname.match(
      /^\/api\/flow\/profiles\/(FLOW-[a-f0-9]{16})(?:\/(taught|exposures|papers|results|strategy|export|import|preview|templates|learner-key|learn|dungeon|bank\/(?:catalog|question|state))(?:\/([FT]-[a-f0-9]{16})(?:\/(student))?)?)?$/,
    );
    if (!match) throw fail('没有找到此接口。', 404);
    const [, id, action, paperId, output] = match;
    const bankRoute = action?.startsWith('bank/');
    const bank = bankRoute || action === 'learn' ? await import('./integrated-bank.mjs') : null;
    const learning = action === 'learn' ? await import('./learning-domain.mjs') : null;
    // Read only after awaiting the body: the remaining transaction is synchronous and atomic in this process.
    const input = ['POST', 'PATCH'].includes(req.method) ? await body(req) : null,
      p = read(id);
    const role = authorize(req, p, action);
    if (action !== 'dungeon') p.bankPolicy ??= defaultBankPolicy();
    if (
      (output && action !== 'papers') ||
      (paperId &&
        !(action === 'templates'
          ? paperId.startsWith('T-')
          : ['papers', 'results'].includes(action) && paperId.startsWith('F-')))
    )
      throw fail('没有找到此接口。', 404);
    if (action === 'learner-key' && req.method === 'POST') {
      json(res, 200, { learnerKey: learnerKey(p) });
      return true;
    }
    if (action === 'dungeon') {
      if (req.method === 'GET') {
        json(res, 200, { revision: p.revision, dungeon: dungeonView(p, role) });
      } else if (req.method === 'POST') {
        const revision = p.revision;
        const result = dungeonAction(p, input, role);
        if (revision !== p.revision) save(p);
        json(res, 200, result);
      } else throw fail('不支持此专题操作。', 405);
      return true;
    }
    if (action === 'learn') {
      if (!['GET', 'POST'].includes(req.method)) throw fail('不支持此学习操作。', 405);
      const familyBank = bank.profileBank(dataDir, p);
      const result = req.method === 'GET'
        ? { map: learning.learningMap(p, familyBank) }
        : learning.learningAction(p, familyBank, input);
      const dungeon = dungeonView(p, 'learner');
      if (dungeon) result.map.dungeon = dungeon;
      if (req.method === 'POST') save(p);
      json(res, 200, req.method === 'GET' ? result.map : result);
      return true;
    }
    if (bankRoute) {
      await bank.serveBank({ req, res, url, action: action.slice('bank/'.length), profile: p, dataDir, json, body: async () => input });
      return true;
    }
    if (!action && req.method === 'GET') {
      const unchanged = Number.isSafeInteger(p.revision) && url.searchParams.get('sinceRevision') === String(p.revision);
      json(res, 200, unchanged ? { unchanged: true } : view(p));
      return true;
    }
    if (!action && req.method === 'DELETE') {
      remove(id);
      json(res, 200, { deleted: true });
      return true;
    }
    if (action === 'preview' && !paperId && req.method === 'POST') {
      const options = normalizeOptions(input);
      json(
        res,
        200,
        options.quotaRows
          ? quotaPreview(content.terms, options, p)
          : selectionPreview(termFor(options.term), options, p, content.terms),
      );
      return true;
    }
    if (action === 'templates') {
      const templates = p.templates || [];
      if (req.method === 'GET' && !paperId) {
        json(res, 200, templates);
        return true;
      }
      if ((req.method === 'POST' && !paperId) || (req.method === 'PATCH' && paperId)) {
        if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 80)
          throw fail('方案名称请填1至80字。');
        if (!input.options?.quotaRows) throw fail('方案需包含配额条件。');
        const options = normalizeOptions(input.options),
          prior = templates.find((t) => t.id === paperId),
          now = new Date().toISOString();
        if (paperId && !prior) throw fail('配卷方案不存在。', 404);
        if (prior && input.revision !== prior.revision) throw fail('配卷方案已更新，请重新载入后修改。', 409);
        if (!prior && templates.length >= 100)
          throw fail('最多保存100个配卷方案，请先删除不再需要的方案。', 409);
        const template = {
          id: prior?.id || 'T-' + crypto.randomBytes(8).toString('hex'),
          name: input.name.trim(),
          options,
          revision: (prior?.revision || 0) + 1,
          createdAt: prior?.createdAt || now,
          updatedAt: now,
        };
        p.templates = prior
          ? templates.map((t) => (t.id === prior.id ? template : t))
          : [...templates, template];
        p.revision++;
        save(p);
        json(res, prior ? 200 : 201, template);
        return true;
      }
      if (req.method === 'DELETE' && paperId) {
        if (!templates.some((t) => t.id === paperId)) throw fail('配卷方案不存在。', 404);
        p.templates = templates.filter((t) => t.id !== paperId);
        p.revision++;
        save(p);
        json(res, 200, { deleted: true });
        return true;
      }
    }
    if (action === 'taught' && req.method === 'PATCH') {
      const t = openTerm(input.term);
      yearFor(input.year);
      if (!t.methods.some((m) => m.id === input.methodId) || typeof input.taught !== 'boolean')
        throw fail('方法标记无效。');
      if (input.revision !== p.revision) throw fail('档案已被其他页面更新，请刷新后重试。', 409);
      const k = scope(input.term, input.year),
        ids = new Set(p.taught[k] || []);
      if (input.taught) ids.add(input.methodId);
      else ids.delete(input.methodId);
      p.taught[k] = [...ids];
      const m = t.methods.find((m) => m.id === input.methodId);
      p.taughtRevisions ||= {};
      p.taughtRevisions[k] ||= {};
      if (input.taught) p.taughtRevisions[k][m.id] = m.methodRevision ?? m.revision ?? 1;
      else delete p.taughtRevisions[k][m.id];
      p.revision++;
      save(p);
      json(res, 200, view(p));
      return true;
    }
    if (action === 'exposures' && req.method === 'POST') {
      const t = openTerm(input.term);
      yearFor(input.year);
      const q = t.questions.find((q) => q.id === input.questionId);
      if (!q || !['question', 'solution', 'source-page', 'outside'].includes(input.kind))
        throw fail('题目接触记录无效。');
      if (input.kind === 'source-page' && (q.source.kind !== 'original' || !Number.isInteger(q.source.pdf)))
        throw fail('配套改编没有可登记为原题的整张来源页。');
      const displayedPage = input.pdfPage ?? q.source.pdf;
      if (
        input.kind === 'source-page' &&
        (!Number.isInteger(displayedPage) || !(q.sourcePages || [q.source.pdf]).includes(displayedPage))
      )
        throw fail('展示页必须属于本题已核验的来源页。');
      if (input.revision !== p.revision) throw fail('档案已更新，请刷新后重试。', 409);
      const members =
        input.kind === 'source-page'
          ? t.questions.filter(
              (x) =>
                x.source.kind === 'original' &&
                x.source.book === q.source.book &&
                (x.sourcePages || [x.source.pdf]).includes(displayedPage),
            )
          : [q];
      const bank = Object.values(content.terms).flatMap((term) => term.questions);
      const identities = independentQuestionKeys(bank);
      const families = new Set(members.map((member) => identities.get(member.id)));
      const keys = new Set();
      for (const member of bank)
        if (families.has(identities.get(member.id))) {
          keys.add(member.sourceKey);
          if (member.exposureGroup) keys.add('group:' + member.exposureGroup);
        }
      if (input.kind === 'source-page') keys.add(`page:${input.term}-${q.source.book}:${displayedPage}`);
      p.exposures ||= [];
      for (const sourceKey of keys)
        if (sourceKey && !p.exposures.some((x) => x.sourceKey === sourceKey))
          p.exposures.push({
            sourceKey,
            term: input.term,
            year: input.year,
            kind: input.kind,
            at: new Date().toISOString(),
          });
      for (const member of members) {
        const record = p.exposures.find((event) => event.sourceKey === member.sourceKey);
        if (record && !record.question) {
          const fields = [
            'id',
            'stableId',
            'sourceKey',
            'familyId',
            'sourceIdentity',
            'exposureGroup',
            'parentId',
            'parentQuestionKey',
            'sourceQuestionId',
            'sourceAliases',
            'confirmedSameSourceGroups',
            'aliases',
            'sameAs',
            'duplicateOf',
            'canonicalId',
            'originId',
            'crossPageOf',
            'adaptedFrom',
            'adaptation',
            'relations',
          ];
          record.question = Object.fromEntries(
            fields.filter((field) => member[field] != null).map((field) => [field, member[field]]),
          );
        }
      }
      p.revision++;
      save(p);
      json(res, 200, view(p));
      return true;
    }
    if (action === 'papers' && !paperId && req.method === 'POST') {
      const { created, paper } = issuePaper(p, input);
      if (created) save(p);
      json(res, created ? 201 : 200, paper);
      return true;
    }
    if (action === 'papers' && paperId && req.method === 'GET') {
      const paper = p.papers.find((x) => x.id === paperId);
      if (!paper) throw fail('试卷不存在。', 404);
      json(res, 200, output ? studentView(paper) : paper);
      return true;
    }
    if (action === 'results' && paperId && req.method === 'PATCH') {
      const result = reviseResult(p, paperId, input);
      save(p);
      json(res, 200, result);
      return true;
    }
    if (action === 'import' && req.method === 'POST') {
      yearFor(input.year);
      if (
        typeof input.code !== 'string' ||
        !/^[A-Z2-9]{6}$/.test(input.code) ||
        typeof input.key !== 'string' ||
        !input.key
      )
        throw fail('旧课堂入口无效。');
      const room = readRoom(input.code);
      const a = Buffer.from(input.key),
        b = Buffer.from(room.teacherKey || '');
      if (!b.length || a.length !== b.length || !crypto.timingSafeEqual(a, b))
        throw fail('需要旧课堂教师身份。', 401);
      const term = room.curriculumId || '6b',
        t = termFor(term),
        sourceKeys = [];
      for (const paper of room.assessments || [])
        for (const q of paper.items) {
          const matching = t.questions.find(
            (x) =>
              x.id === q.id ||
              x.id === q.appQuestionId ||
              (x.source.book === q.source?.book &&
                x.source.pdf === q.source?.pdf &&
                String(x.source.number) === String(q.source?.number)),
          );
          if (matching) sourceKeys.push(matching.sourceKey);
        }
      const record = {
        code: input.code,
        year: input.year,
        term,
        sourceKeys: [...new Set(sourceKeys)],
        at: new Date().toISOString(),
        paperCount: (room.assessments || []).length,
      };
      p.imports = p.imports.filter((x) => !(x.code === input.code && x.year === input.year));
      p.imports.push(record);
      p.revision++;
      save(p);
      json(res, 200, record);
      return true;
    }
    if (action === 'strategy' && req.method === 'GET') {
      json(res, 200, strategy(p, url.searchParams.get('term'), url.searchParams.get('year')));
      return true;
    }
    if (action === 'export' && req.method === 'GET') {
      const { requests, ...safe } = view(p);
      json(res, 200, { format: 'momo-three-step-1', exportedAt: new Date().toISOString(), ...safe });
      return true;
    }
    throw fail('不支持此操作。历史试卷保持原样。', 405);
  };
}
