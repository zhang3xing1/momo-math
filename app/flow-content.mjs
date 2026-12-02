import {readFileSync} from 'node:fs';

const mimeTypes = {png:'image/png', jpg:'image/jpeg', svg:'image/svg+xml', webp:'image/webp', gif:'image/gif'};
const readJson = url => JSON.parse(readFileSync(url, 'utf8'));

export function loadFlowContent() {
  const content = readJson(new URL('./flow-content.json', import.meta.url));
  for (const book of Object.values(content.terms)) {
    if (!book.questionFiles) continue;
    book.questions = book.questionFiles.flatMap(file => {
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
      const bytes = readFileSync(new URL('./public/assets/' + file, import.meta.url));
      question.diagram = 'data:' + mimeTypes[match[1]] + ';base64,' + bytes.toString('base64');
      delete question.studentDiagramAsset;
    }
  }
  return content;
}
