import fs from 'node:fs';
import { fail } from './flow-domain.mjs';

// The catalog and images live outside public/. Only the requested question is sent.
const pack = JSON.parse(fs.readFileSync(new URL('./dungeon/pack.json', import.meta.url), 'utf8'));
const byId = new Map();
const roles = ['example', 'practice', 'challenge'];
for (const [index, stage] of pack.stages.entries()) {
  if (stage.number !== index + 1 || stage.tasks.length !== roles.length) throw Error('专题关卡配置无效');
  for (const [slot, task] of stage.tasks.entries()) {
    if (!/^[1-4]-[0-9]{2}$/.test(task.id) || task.id !== stage[roles[slot]] || byId.has(task.id))
      throw Error('专题题源配置无效');
    byId.set(task.id, { stage, task });
  }
}

function compatible(saved) {
  return saved.id === pack.id && saved.version === pack.version && saved.source === pack.source;
}

// Neither a read nor a teacher preview initializes an old profile on disk.
function state(profile) {
  const saved = profile.dungeon;
  if (saved && !compatible(saved)) throw fail('专题版本已变化，请先核对档案中的专题记录。', 409);
  return saved ?? {
    id: pack.id, version: pack.version, source: pack.source,
    enabled: false, assigned: null, lastId: null, items: {},
  };
}

export function dungeonView(profile, role) {
  const teacher = role === 'teacher';
  if (!teacher && (profile.dungeon?.enabled !== true || !compatible(profile.dungeon))) return null;
  const { enabled, assigned, lastId, items } = state(profile);
  return {
    enabled, assigned, lastId,
    stages: pack.stages.map(({ number, title, aim, check, challengeCheck, guide, goal, tasks }) => ({
      number, title, aim, check, challengeCheck,
      ...(teacher && { guide, goal }),
      tasks: tasks.map(({ id, title }) => ({
        id, title, status: items[id]?.status ?? 'new',
        opened: items[id]?.opened === true, help: items[id]?.help ?? [],
      })),
    })),
  };
}

function image(id, type) {
  const file = new URL('./dungeon/images/' + id + '.' + type, import.meta.url);
  try {
    return 'data:image/' + type + ';base64,' + fs.readFileSync(file, 'base64');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    throw fail('这道题的题图或解析暂时缺失，请联系老师。', 409);
  }
}

function question(task, withAnswer) {
  const { id, title, check, note } = task;
  const prompt = { id, title, pic: image(id, 'png') };
  if (!withAnswer) return prompt;
  return { ...prompt, answer: image(id, 'webp'), check, note };
}

function markOpened(saved, id) {
  saved.items[id] ??= { status: 'new', opened: true, help: [] };
}

function practice(saved, action, id) {
  const row = byId.get(id);
  if (!row) throw fail('未找到该专题题目。', 404);
  const { task, stage } = row;
  const isExample = id === stage.example;
  if (isExample && action !== 'example') throw fail('例题只用于讲解。');
  if (action === 'open') {
    const prompt = question(task, false);
    saved.lastId = id;
    markOpened(saved, id);
    return { question: prompt };
  }
  const item = saved.items[id];
  if (!isExample && !item?.opened) throw fail('请先打开这道练习。', 409);
  if (action === 'learn' || action === 'leave') {
    item.status = action === 'learn' ? 'learned' : 'retry';
    return {};
  }
  const detail = action === 'hint'
    ? { hint: task.first }
    : { question: question(action === 'example' ? stage.tasks[0] : task, true) };
  // A direct example view has no associated practice and never moves the resume point.
  if (action === 'example') markOpened(saved, stage.example);
  const label = helpLabels[action];
  if (!isExample && !item.help.includes(label)) item.help.push(label);
  return detail;
}

const helpLabels = { hint: '看过提示', example: '看过例题', answer: '核对过答案' };
const teacherActions = ['enable', 'assign', 'prepare', 'present'];
const practiceActions = ['open', ...Object.keys(helpLabels), 'learn', 'leave'];

export function dungeonAction(profile, input, role) {
  const { action, revision, id, enabled, number } = input;
  if (teacherActions.includes(action)) {
    if (role !== 'teacher') throw fail('需要该档案的教师入口。', 403);
  } else {
    if (profile.dungeon?.enabled !== true) throw fail('这个专题尚未开放。', 403);
    if (!practiceActions.includes(action)) throw fail('专题操作无效。');
  }
  const field = action === 'enable' ? 'enabled' : action === 'assign' ? 'number' : 'id';
  if (!Number.isSafeInteger(revision) || revision < 0 || revision === Number.MAX_SAFE_INTEGER ||
      !Object.hasOwn(input, field) || Object.keys(input).some(key => !['action', 'revision', field].includes(key)))
    throw fail('专题操作无效。');
  if (revision !== profile.revision) throw fail('档案已更新，请重新读取专题。', 409);
  const saved = state(profile);
  let detail = {};
  if (action === 'prepare' || action === 'present') {
    const task = byId.get(id)?.task;
    if (!task) throw fail('未找到该专题题目。', 404);
    detail.question = question(task, action === 'prepare');
    if (action === 'prepare') Object.assign(detail.question, { first: task.first, trap: task.trap });
  } else {
    if (action === 'enable') {
      if (typeof enabled !== 'boolean') throw fail('开放状态无效。');
      saved.enabled = enabled;
    } else if (action === 'assign') {
      if (number !== null && !pack.stages.some(stage => stage.number === number)) throw fail('专题关号无效。');
      saved.assigned = number;
    } else {
      detail = practice(saved, action, id);
    }
    profile.dungeon = saved;
    profile.revision++;
  }
  return { revision: profile.revision, dungeon: dungeonView(profile, role), ...detail };
}
