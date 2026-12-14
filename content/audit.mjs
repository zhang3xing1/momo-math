// Independent editorial audit. A known gap remains a failure here even if it
// exactly matches a historical fixture in the behavioral regression suite.
import { content } from '../app/flow.mjs';
import { independentQuestionKeys, methodQuality } from '../app/public/flow-selection.js';
import { questionPublishable } from '../app/public/flow-contract.js';

const books = Object.values(content.terms);
const identities = independentQuestionKeys(books.flatMap((book) => book.questions));
for (const { id, methods, questions } of books) {
  const incomplete = [];
  for (const method of methods) {
    const candidates = questions.filter(
      (q) => q.methodId === method.id || method.lessonQuestionIds?.includes(q.id),
    );
    const quality = methodQuality(method, candidates, identities);
    if (!quality.ready)
      incomplete.push({
        id: method.id,
        missing: quality.checks.filter(([, ok]) => !ok).map(([name]) => name),
      });
  }
  const missingReasons = ['7a', '7b'].includes(id)
    ? questions
        .filter((q) => !q.difficultyReason)
        .map((q) => ({ id: q.id, publishable: questionPublishable(q, id) }))
    : [];
  if (incomplete.length || missingReasons.length) process.exitCode = 1;
  console.log(
    JSON.stringify({
      id,
      incomplete: incomplete.length,
      grade7MissingReasons: missingReasons.length,
      ...(process.argv.includes('--details') && { methods: incomplete, questions: missingReasons }),
    }),
  );
}
