import { CURRENT_ROUTE, visibleTerm } from './flow-contract.js';

export function teachingChapters(content) {
  const chapters = [], seen = new Set();
  function add(term, chapter, inTeachingRoute) {
    const book = content.terms[term];
    const source = book?.chapters?.find(item => item.id === chapter);
    const key = `${term}:${chapter}`;
    if (!book || !visibleTerm(term, book) || !source || seen.has(key)) return;
    seen.add(key);
    chapters.push({ term, chapter, title: source.title, inTeachingRoute });
  }
  for (const { term, chapter } of content.teachingRoute ?? CURRENT_ROUTE) add(term, chapter, true);
  for (const [term, book] of Object.entries(content.terms)) {
    for (const chapter of book.chapterOrder ?? []) add(term, chapter, false);
    for (const { id } of book.chapters ?? []) add(term, id, false);
  }
  return chapters;
}
