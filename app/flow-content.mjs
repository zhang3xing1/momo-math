import { createHash } from 'node:crypto';
import { accessSync, readFileSync } from 'node:fs';

const mimeTypes = {
  png: 'image/png',
  jpg: 'image/jpeg',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  gif: 'image/gif',
};
const readJson = (url) => JSON.parse(readFileSync(url, 'utf8'));

// Keep the original inline API and snapshot format. Only materialize bytes for
// consumers that access the diagram, never for ordinary linked navigation.
const linkedDiagrams = new WeakMap();
export function linkedQuestion(question) {
  const diagram = linkedDiagrams.get(question);
  if (!diagram) return null;
  const result = {};
  for (const key of Object.keys(question)) result[key] = key === 'diagram' ? diagram : question[key];
  return result;
}

export function loadFlowContent() {
  const content = readJson(new URL('./flow-content.json', import.meta.url));
  for (const book of Object.values(content.terms)) {
    if (!book.questionFiles) continue;
    book.questions = book.questionFiles.flatMap((file) => {
      if (!/^flow-books\/[78][ab]\/\d+\.json$/.test(file) || file.split('/')[1] !== book.id)
        throw new Error('Invalid question bank file: ' + file);
      return readJson(new URL(file, import.meta.url));
    });
    delete book.questionFiles;
    for (const question of book.questions) {
      const file = question.studentDiagramAsset;
      if (!file) continue;
      const match = /^[a-f0-9]{64}\.(png|jpg|svg|webp|gif)$/.exec(file);
      if (!match) throw new Error('Invalid student diagram for ' + question.id);
      const url = new URL('./public/assets/' + file, import.meta.url);
      accessSync(url);
      linkedDiagrams.set(question, '/assets/' + file);
      Object.defineProperty(question, 'diagram', {
        enumerable: true,
        configurable: true,
        get() {
          const bytes = readFileSync(url);
          if (createHash('sha256').update(bytes).digest('hex') !== file.split('.')[0])
            throw Object.assign(Error('题图与内容包不符：' + question.id), { status: 409 });
          return 'data:' + mimeTypes[match[1]] + ';base64,' + bytes.toString('base64');
        },
        set(value) {
          linkedDiagrams.delete(this);
          Object.defineProperty(this, 'diagram', {
            value,
            writable: true,
            configurable: true,
            enumerable: true,
          });
        },
      });
      delete question.studentDiagramAsset;
    }
  }
  return content;
}
