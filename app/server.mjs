import http from 'node:http';
import { createFlow, content as flowContent } from './flow.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { questions } from './curriculum.mjs';
import { getCatalog, roomCatalog, roomQuestion, roomMethod, methodReady, catalogView, visibleQuestion, methodState } from './catalogs.mjs';
import { upperAssessmentCatalog, upperFingerprint, buildUpperAssessment } from './upper-assessment.mjs';
import { buildAssessment, assessmentCatalog, requestFingerprint, paperSummary, renderStudentPaper } from './assessment.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const bankAssets = new Map([
  ['/bank/', 'index.html'], ['/bank/index.html', 'index.html'],
  ['/bank/app.js', 'app.js'], ['/bank/style.css', 'style.css'],
]);
const token = () => crypto.randomBytes(24).toString('hex');
const validCode = /^[A-Z2-9]{6}$/;
const clean = (s, max) => typeof s === 'string' ? s.trim().slice(0, max) : '';
const fail = (status, message) => Object.assign(new Error(message), { status });
const sameToken = (a, b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function createApp({ dataDir = process.env.DATA_DIR || path.join(root, 'data'), version = process.env.APP_VERSION || 'local' } = {}) {
  const manifestFile=path.join(root,'release-manifest.json');
  const manifest=fs.existsSync(manifestFile)?JSON.parse(fs.readFileSync(manifestFile,'utf8')):null;
  fs.mkdirSync(dataDir, { recursive: true });
  const filename = code => path.join(dataDir, `${code}.json`);
  function read(code) {
    if (!validCode.test(code)) throw fail(404, '没有找到这个课堂，请检查课堂码。');
    try { return JSON.parse(fs.readFileSync(filename(code), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') throw fail(404, '没有找到这个课堂，请检查课堂码。'); throw error; }
  }
  function save(room) {
    const dest = filename(room.code), temp = `${dest}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(room), { mode: 0o600 });
    fs.renameSync(temp, dest);
  }
  function auth(req, room) {
    const key = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (sameToken(key, room.teacherKey)) return { teacher: true };
    const learner = room.learners.find(item => sameToken(key, item.key));
    if (learner) return { teacher: false, learner };
    throw fail(401, '课堂身份已失效，请重新加入。');
  }
  function view(room, who) {
    const q = roomQuestion(room);
    return {
      code: room.code, curriculumId: room.curriculumId || '6b', title: room.title, createdAt: room.createdAt, updatedAt: room.updatedAt, revision: room.revision,
      role: who.teacher ? 'teacher' : 'learner', learnerId: who.learner?.id,
      question: visibleQuestion(room, who.teacher),
      concept: room.conceptVisible ? q.teachingConcept || null : null,
      methodState: who.teacher && room.curriculumId === '6a' ? methodState(room) : undefined,
      methodJournal: who.teacher ? room.methodJournal || [] : undefined,
      mode: room.mode, board: room.board, teacherNote: who.teacher ? room.teacherNote : undefined,
      progress: room.progress,
      learners: who.teacher ? room.learners.map(({ id, name }) => ({ id, name })) : undefined,
      responses: room.responses.filter(r => who.teacher || r.learnerId === who.learner.id),
      learnerCount: room.learners.length,
    };
  }
  const touch = room => { room.revision++; room.updatedAt = new Date().toISOString(); save(room); };
  async function body(req, limit = 32_768) {
    if (!(req.headers['content-type'] || '').startsWith('application/json')) throw fail(415, '请使用 JSON 请求。');
    if (Number(req.headers['content-length']) > limit) { req.resume(); throw fail(413, '内容过长，请缩短后再试。'); }
    const chunks = []; let size = 0;
    // Keep the connection alive long enough to return 413, including chunked requests.
    try {
      for await (const chunk of req.iterator({ destroyOnReturn: false })) { size += chunk.length; if (size > limit) throw fail(413, '内容过长，请缩短后再试。'); chunks.push(chunk); }
    } catch (error) { if (error.status === 413) req.resume(); throw error; }
    try { const result = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!result || typeof result !== 'object' || Array.isArray(result)) throw Error(); return result; }
    catch { throw fail(400, '请求内容格式不正确。'); }
  }
  const json = (res, status, value) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
  // Flow allows 20 quota rows and 100 results with up to 500 evidence characters each.
  // The legacy classroom API retains its existing 32 KiB request limit.
  const flow = createFlow({dataDir,body:req=>body(req,262_144),json});
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try {
      if (['POST', 'PATCH', 'DELETE'].includes(req.method) && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw fail(403, '此请求的来源不被允许。');
      const url = new URL(req.url, 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);
      if (await flow(req,res,url)) return;
      if (pathname === '/api/health' && req.method === 'GET') return json(res, 200, { ok: true, app: 'momo-math', version, ...(manifest?{manifestVersion:manifest.version,sourceSha256:manifest.sourceSha256}:{}), questions: questions.length, flow: { version: flowContent.version, terms: Object.fromEntries(Object.entries(flowContent.terms).map(([id,t])=>[id,{methods:t.methods.length,questions:t.questions.length}])) } });
      if (pathname === '/api/catalog' && req.method === 'GET') return json(res, 200, catalogView(url.searchParams.get('curriculum') || '6b'));
      if (pathname === '/api/assessment-catalog' && req.method === 'GET') return json(res, 200, assessmentCatalog());
      if (pathname === '/api/rooms' && req.method === 'POST') {
        const input = await body(req);
        const curriculum = getCatalog(input.curriculumId || '6b');
        let code;
        do { const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; code = Array.from(crypto.randomBytes(6), b => alphabet[b % alphabet.length]).join(''); } while (fs.existsSync(filename(code)));
        const now = new Date().toISOString();
        const room = { code, curriculumId: curriculum.id, title: clean(input.title, 40) || '我们的数学课堂', teacherKey: token(), createdAt: now, updatedAt: now, revision: 1, questionId: curriculum.questions[0].id, mode: 'teach', revealed: 0, hintVisible: false, board: '', teacherNote: '', progress: {}, learners: [], responses: [] };
        room.exposureHistory = { [room.questionId]: { steps: 0, hint: false } };
        if (curriculum.id === '6a') room.questionSnapshots = { [room.questionId]: structuredClone(roomQuestion(room)) };
        save(room); return json(res, 201, { code, key: room.teacherKey, state: view(room, { teacher: true }) });
      }
      const assessmentMatch = pathname.match(/^\/api\/rooms\/([A-Z2-9]{6})\/assessments(?:\/(T-[0-9]{8}-[A-F0-9]{8})(?:\/(student))?)?$/);
      if (assessmentMatch) {
        const [, code, id, output] = assessmentMatch;
        const input = req.method === 'POST' ? await body(req) : null;
        const room = read(code), who = auth(req, room);
        if (!who.teacher) throw fail(403, '只有教师可以组卷和查看教师资料。');
        const papers = room.assessments || [];
        if (!id && req.method === 'GET') return json(res, 200, { papers: papers.map(paperSummary).reverse() });
        if (!id && req.method === 'POST') {
          const requestId = clean(input.requestId, 80);
          if (!requestId) throw fail(400, '组卷请求编号缺失，请重试。');
          const fingerprint = room.curriculumId === '6a' ? upperFingerprint(input) : requestFingerprint(input);
          const previous = Object.hasOwn(room.assessmentRequests || {}, requestId) ? room.assessmentRequests[requestId] : null;
          if (previous) {
            if (previous.fingerprint !== fingerprint) throw fail(409, '该请求已经生成过试卷，请重新发起组卷。');
            return json(res, 200, papers.find(p => p.id === previous.id));
          }
          if (papers.length >= 100) throw fail(409, '本课堂已保存100份试卷，请导出后在新课堂继续。');
          const paper = room.curriculumId === '6a' ? buildUpperAssessment(input, room) : buildAssessment(input, room);
          room.assessments = [...papers, paper];
          room.assessmentRequests = { ...room.assessmentRequests, [requestId]: { id: paper.id, fingerprint } };
          touch(room); return json(res, 201, paper);
        }
        if (id && req.method === 'GET') {
          const paper = papers.find(p => p.id === id);
          if (!paper) throw fail(404, '没有找到这份试卷。');
          if (output === 'student') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="${id}-student.html"` });
            return res.end(renderStudentPaper(paper));
          }
          return json(res, 200, paper);
        }
        throw fail(405, '已保存的试卷保留原样；请生成新卷。');
      }
      const catalogMatch = pathname.match(/^\/api\/rooms\/([A-Z2-9]{6})\/(catalog|assessment-catalog)$/);
      if (catalogMatch && req.method === 'GET') {
        const room = read(catalogMatch[1]), who = auth(req, room);
        if (catalogMatch[2] === 'catalog') return json(res, 200, catalogView(room, who.teacher));
        if (!who.teacher) throw fail(403, '只有教师可以查看组卷目录。');
        return json(res, 200, room.curriculumId === '6a' ? upperAssessmentCatalog(room) : assessmentCatalog());
      }
      const match = pathname.match(/^\/api\/rooms\/([A-Z2-9]{6})(?:\/(join|responses|export))?$/);
      if (match) {
        const [, code, action] = match;
        // Consume the body before reading the current room so concurrent requests cannot overwrite new records.
        const input = ['POST', 'PATCH'].includes(req.method) ? await body(req) : null;
        const room = read(code);
        if (action === 'join' && req.method === 'POST') {
          const name = clean(input.name, 24);
          if (!name) throw fail(400, '请填写一个课堂称呼。');
          if (room.learners.length >= 30) throw fail(409, '课堂人数已达上限。');
          const learner = { id: crypto.randomUUID(), name, key: token() };
          room.learners.push(learner); touch(room);
          return json(res, 201, { code, key: learner.key, state: view(room, { teacher: false, learner }) });
        }
        const who = auth(req, room);
        if (!action && req.method === 'GET') {
          if (url.searchParams.get('since') === String(room.revision)) return json(res, 200, { unchanged: true, revision: room.revision });
          return json(res, 200, view(room, who));
        }
        if (!action && req.method === 'PATCH') {
          if (!who.teacher) throw fail(403, '只有教师可以切题、展示解法和修改板书。');
          if (input.questionId && !roomQuestion(room, input.questionId)) throw fail(400, '题目不存在。');
          if (input.expectedQuestionId && input.expectedQuestionId !== room.questionId) throw fail(409, '题目已切换，请刷新课堂状态后重试。');
          if (input.questionId && room.curriculumId === '6a') {
            const target = roomQuestion(room, input.questionId);
            if (target.role === 'practice' && !methodReady(room, target.methodId)) throw fail(409, '请先完成本方法教学并记录；第1章可先记录完整独立初检。');
          }
          if (input.questionId && input.questionId !== room.questionId) {
            room.exposureHistory ||= {};
            room.exposureHistory[room.questionId] ||= { steps: room.revealed, hint: room.hintVisible };
            room.questionId = input.questionId; room.revealed = 0; room.hintVisible = false; room.conceptVisible = false; room.board = '';
            room.mode = ['practice','diagnostic'].includes(roomQuestion(room).role) ? 'practice' : 'teach';
          }
          if (input.mode === 'practice' && room.curriculumId === '6a' && roomQuestion(room).role !== 'diagnostic' && !methodReady(room, roomQuestion(room).methodId)) throw fail(409, '请先完成本方法教学并记录，再进入练习。');
          if (input.mode !== undefined) { if (!['teach', 'practice'].includes(input.mode)) throw fail(400, '课堂模式不正确。'); if (input.mode === 'practice' && room.mode !== 'practice') { room.revealed = 0; room.hintVisible = false; room.conceptVisible = false; room.board = ''; } room.mode = input.mode; }
          if (input.revealed !== undefined) {
            if (!Number.isInteger(input.revealed) || input.revealed < 0 || input.revealed > roomQuestion(room).steps.length) throw fail(400, '解法步骤无效。');
            room.revealed = input.revealed;
          }
          if (typeof input.hintVisible === 'boolean') room.hintVisible = input.hintVisible;
          if (input.board !== undefined) { if (typeof input.board !== 'string' || input.board.length > 4000) throw fail(400, '板书最多 4000 字。'); room.board = input.board; }
          if (input.teacherNote !== undefined) { if (typeof input.teacherNote !== 'string' || input.teacherNote.length > 4000) throw fail(400, '备课笔记最多 4000 字。'); room.teacherNote = input.teacherNote; }
          if (input.progress !== undefined) {
            if (!['discussed', 'revisit', 'independent'].includes(input.progress)) throw fail(400, '记录状态不正确。');
            room.progress[room.questionId] = { status: input.progress, at: new Date().toISOString() };
          }
          if (input.conceptVisible !== undefined) {
            if (room.curriculumId !== '6a' || typeof input.conceptVisible !== 'boolean') throw fail(400, '概念展示状态无效。');
            room.conceptVisible = input.conceptVisible;
          }
          if (input.teaching !== undefined || input.observation !== undefined) {
            if (room.curriculumId !== '6a') throw fail(400, '方法记录仅用于六上课堂。');
            const q = roomQuestion(room), m = roomMethod(room, q.methodId);
            room.methodJournal ||= [];
            if (room.methodJournal.length >= 5000) throw fail(409, '方法记录已满，请导出后开新课堂。');
            let event;
            if (input.teaching !== undefined) {
              const note = clean(input.teaching?.note, 2000);
              if (!note) throw fail(400, '请填写实际教学观察。');
              event = { type:'teaching', note };
            } else {
              const o = input.observation;
              const choices = ['未观察','需补教','部分完成','本次独立完成'];
              if (!o || !['初始检查','课堂讲解','独立练习'].includes(o.basis) || !['selection','execution','explanation'].every(k=>choices.includes(o[k])) || !['未记录','无提示','一般提醒','提示方法','示范步骤'].includes(o.support) || !['暂不判断，继续收集证据','回到先备知识','同方法换表示补讲','本方法继续独立练习','进入下一方法','另备不同题做隔次检查'].includes(o.next)) throw fail(400, '请完整选择观察依据与各维度。');
              if (o.basis === '初始检查' && (m.chapter !== 1 || q.role !== 'diagnostic')) throw fail(400, '初始检查应对应第1章的初检题。');
              const evidence = clean(o.evidence, 2000);
              if (!evidence) throw fail(400, '请填写实际作答证据。');
              event = {type:'observation',basis:o.basis,selection:o.selection,execution:o.execution,explanation:o.explanation,support:o.support,evidence,next:o.next};
            }
            room.methodJournal.push({...event,methodId:m.id,questionId:q.id,time:new Date().toISOString()});
          }
          if (room.curriculumId === '6a') {
            room.questionSnapshots ||= {};
            room.questionSnapshots[room.questionId] ||= structuredClone(roomQuestion(room));
          }
          room.exposureHistory ||= {};
          const prior = room.exposureHistory[room.questionId] || { steps: 0, hint: false };
          room.exposureHistory[room.questionId] = { steps: Math.max(prior.steps, room.revealed), hint: prior.hint || room.hintVisible, ...(room.curriculumId === '6a' ? { concept: prior.concept || !!room.conceptVisible } : {}) };
          touch(room); return json(res, 200, view(room, who));
        }
        if (action === 'responses' && req.method === 'POST') {
          if (who.teacher) throw fail(403, '请在学习者页面提交思路。');
          const text = clean(input.text, 2000), feeling = clean(input.feeling, 20);
          if (!text) throw fail(400, '先写一点你的思路或问题吧。');
          if (!['need-help', 'with-hint', 'independent'].includes(feeling)) throw fail(400, '请选择当前理解程度。');
          const requestId = clean(input.requestId, 80);
          if (!requestId) throw fail(400, '提交编号缺失，请重试。');
          const previous = room.responses.find(r => r.learnerId === who.learner.id && r.requestId === requestId);
          if (previous) {
            if (previous.questionId !== input.questionId || previous.text !== text || previous.feeling !== feeling) throw fail(409, '此提交编号已记录不同的作答。');
            return json(res, 200, view(room, who));
          }
          if (input.questionId !== room.questionId) throw fail(409, '教师已经切换题目，请查看当前题目后再提交。');
          if (room.responses.length >= 5000) throw fail(409, '此课堂记录已满，请导出后创建新课堂。');
          const prior = room.exposureHistory?.[room.questionId] || { steps: 0, hint: false };
          if (room.curriculumId === '6a') { room.questionSnapshots ||= {}; room.questionSnapshots[room.questionId] ||= structuredClone(roomQuestion(room)); }
          room.responses.push({ id: crypto.randomUUID(), requestId, learnerId: who.learner.id, name: who.learner.name, questionId: room.questionId, text, feeling, at: new Date().toISOString(), support: { mode: room.mode, hint: room.hintVisible, steps: room.revealed, roomMaxSteps: Math.max(prior.steps, room.revealed), roomHadHint: prior.hint || room.hintVisible, ...(room.curriculumId === '6a' ? {concept:!!room.conceptVisible,roomHadConcept:prior.concept || !!room.conceptVisible} : {}) } });
          touch(room); return json(res, 201, view(room, who));
        }
        if (action === 'export' && req.method === 'GET') {
          if (!who.teacher) throw fail(403, '只有教师可以导出课堂记录。');
          return json(res, 200, { format: 'momo-classroom-1', exportedAt: new Date().toISOString(), ...view(room, who), responses: room.responses.map(({ requestId, ...r }) => r), assessments: room.assessments || [], questionSnapshots: room.questionSnapshots || {} });
        }
        if (!action && req.method === 'DELETE') {
          if (!who.teacher) throw fail(403, '只有教师可以删除自己的课堂。');
          fs.unlinkSync(filename(code)); return json(res, 200, { deleted: true });
        }
        throw fail(405, '不支持此操作。');
      }
      if (pathname.startsWith('/api/')) throw fail(404, '没有找到此接口。');
      if (!['GET', 'HEAD'].includes(req.method)) throw fail(405, '不支持此操作。');
      if (pathname === '/bank') {
        res.writeHead(308, { Location: '/bank/' + url.search });
        return res.end();
      }
      const bankAsset = bankAssets.get(pathname);
      if (pathname.startsWith('/bank/') && !bankAsset) throw fail(404, '文件不存在。');
      const relative = bankAsset || (pathname === '/' ? 'index.html' : pathname.slice(1));
      if (relative.includes('..') || relative.includes('\\') || relative.includes('\0')) throw fail(404, '文件不存在。');
      const file = path.join(root, bankAsset ? 'bank-admin/public' : 'public', relative);
      let stat; try { stat = fs.statSync(file); } catch { throw fail(404, '文件不存在。'); }
      if (!stat.isFile()) throw fail(404, '文件不存在。');
      const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.gif': 'image/gif' };
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': relative.startsWith('sources/') ? 'public, max-age=86400' : 'no-cache' });
      if (req.method === 'HEAD') res.end(); else fs.createReadStream(file).pipe(res);
    } catch (error) {
      if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : '暂时无法保存或读取课堂，请稍后再试。' });
      if (!error.status) console.error(error);
    }
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const host = process.env.HOST || '127.0.0.1', port = Number(process.env.PORT || 4318);
  const server = createApp();
  server.listen(port, host, () => console.log(JSON.stringify({ app: 'momo-math', host, port, version: process.env.APP_VERSION || 'local', started: new Date().toISOString() })));
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
}
