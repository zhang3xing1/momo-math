// One learned question lights a method. Explore unlit methods before revisiting partial ones.
function recommend(levels, start = 0) {
  let partial;
  for (let i = start; i < levels.length; i++) {
    const level = levels[i];
    if (!level.inTeachingRoute || level.extension || !level.open || level.learned === level.total) continue;
    if (!level.learned) return level;
    partial ??= level;
  }
  return partial;
}

// The learning API orders the teaching chapters first, then the rest of the books.
export function gameLevels(map) {
  const chapters = new Map();
  const awards = new Map((map.medals ?? []).map(({ term, chapter, earnedAt }) => [`${term}-${chapter}`, earnedAt]));
  const levels = [];
  for (const method of map.methods) {
    const { term, chapter, chapterTitle, title, taught, extension } = method;
    const key = `${term}-${chapter}`;
    if (!chapters.has(key)) chapters.set(key, { key, term, chapter, title: chapterTitle, earnedAt: awards.get(key) ?? null,
      methodCount: 0, openMethods: 0, litMethods: 0, retryQuestions: 0 });
    const summary = chapters.get(key);
    summary.methodCount++;
    const questions = taught ? method.questions : [];
    const total = questions.length;
    const learned = questions.filter(q => q.status === 'learned').length;
    const retry = questions.filter(q => q.status === 'retry').length;
    // Chapter totals describe all available methods, independent of the catalogue filters.
    if (total) summary.openMethods++;
    if (learned) summary.litMethods++;
    summary.retryQuestions += retry;
    const phase = !total ? 'closed' : learned === total ? 'done' : learned || retry ? 'progress' : 'idle';
    const id = `${term}:${method.id}`;
    const lastId = questions.some(q => q.id === map.lastId) ? map.lastId : null;
    levels.push({ id, methodId: method.id, pos: levels.length + 1, term, chapter, chapterKey: key,
      inTeachingRoute: method.inTeachingRoute === true, recommended: false,
      chapterTitle, title, taught, extension, open: total > 0, phase, learned, total, retry, questions, lastId });
  }
  const recommended = recommend(levels);
  if (recommended) recommended.recommended = true;
  const focus = levels.find(level => level.lastId) ?? recommended ?? levels.find(level => level.open);
  return { levels, chapters: [...chapters.values()], focusId: focus?.id ?? null, recommendedId: recommended?.id ?? null };
}

// The result screen only looks ahead from the chosen method, even when the compass points elsewhere.
export function nextLevelId({ levels }, currentId) {
  const index = levels.findIndex(level => level.id === currentId);
  if (!levels[index]?.inTeachingRoute) return null;
  return recommend(levels, index + 1)?.id ?? null;
}
