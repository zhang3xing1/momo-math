"""Build the sixth-grade source register separately from verified paper content."""
import base64
import json
import re
import shutil
from editorial import PATCHES

BOOKS = {'a': '6a-enhanced', 'n': '6b-normal', 'b': '6b-enhanced'}


def register_sections(inventory, sections, assets):
    pages = {(p['book'], p['pdf']): p for p in inventory['pages'] if p['book'] in BOOKS.values()}
    by_book = {book['id']: book for book in inventory['books'] if book['id'] in BOOKS.values()}
    anchors = {}
    for section in sections:
        book = section['book']
        meta = by_book[book]
        code = next(k for k, v in BOOKS.items() if v == book)
        start, end = section['pages']
        for pdf in range(start, end+1):
            page = pages[book, pdf]
            if 'sourceExercises' in page:
                raise ValueError('Overlapping sections')
            page.update(sectionTitle=section['title'], sourceExercises=[])
        meta.setdefault('sections', []).append(dict(title=section['title'], chapter=section['chapter'],
                                                    pdf=start, count=len(section['questions'])))
        bounds = section['answerLastNumbers']
        if bounds[-1] != len(section['questions']) or bounds != sorted(set(bounds)):
            raise ValueError(section['title'])
        for number, (pdf, x, y, *continuations) in enumerate(section['questions'], 1):
            pdfs = [pdf, *continuations]
            if pdfs != list(range(pdf, pdf + len(pdfs))) or not start <= pdf <= pdfs[-1] <= end:
                raise ValueError(pdfs)
            index = next(j for j, last in enumerate(bounds) if number <= last)
            answer = section['answerStart'] + index
            # Include the next page if the final answer on this page can continue there.
            overflow = number == bounds[index] and (index+1 < len(bounds) or section.get('answerOverflow'))
            answer_pages = [answer, answer+1] if overflow else [answer]
            record = dict(number=number, pdfPages=pdfs, printedPages=[p-meta['exercisePdfStart']+1 for p in pdfs],
                          answers=[dict(pdf=p, image=assets[f'{code}{p}.webp']) for p in answer_pages],
                          relatedIds=[])
            if x is None:
                record['missingSource'] = section['sourceIssue']
            else:
                record['marker'] = [x, y]
            for p in pdfs:
                key = (book, p, number)
                if key in anchors:
                    raise ValueError(key)
                anchors[key] = record
                pages[book, p]['sourceExercises'].append(record)
    if not all(p.get('sourceExercises') for p in pages.values()):
        raise ValueError('Missing sixth-grade exercise page')
    for book, meta in by_book.items():
        records = [r for (b, p, _), r in anchors.items() if b == book and r['pdfPages'][0] == p]
        meta['sourceCount'] = len(records)
        meta['missingSourceCount'] = sum('missingSource' in r for r in records)
    return anchors, pages


def append_six(app, lock, checked, read, write):
    files = {name: checked(PATCHES, name, digest) for name, digest in lock['six'].items()}
    sections = [json.loads(line) for line in files.pop('six-pages.jsonl').read_text().splitlines()]
    originals = files.pop('six-originals.txt').read_text().splitlines()
    variants = files.pop('six-delayed.txt').read_text().splitlines()
    cards = files.pop('six-cards.jsonl').read_text().splitlines()
    accepted = files.pop('six-accepted.jsonl').read_text().splitlines()
    figures = {name: files.pop(name) for name in list(files) if name.startswith('six-figures/')}
    assets = {}
    for name, path in files.items():
        target = 'public/assets/' + lock['six'][name] + '.webp'
        shutil.copyfile(path, app / target)
        assets[path.name] = '/' + target.removeprefix('public/')
    inventory = read(app / 'flow-inventory.json')
    anchors, pages = register_sections(inventory, sections, assets)
    bank = read(app / 'flow-content.json')
    methods = {}
    for term in ('6a', '6b'):
        for method in bank['terms'][term]['methods']:
            methods[method['id']] = (term, method)
            # Six inherited diagnostics were counted as delayed but cannot enter a check.
            if term == '6a' and method['chapter'] == 1:
                method['counts']['delayedCheck'] -= method['counts']['diagnostic']
        for q in bank['terms'][term]['questions']:
            src = q['source']
            if src['kind'] != 'original':
                continue
            for group in str(src['number']).split('、'):
                number = int(re.match(r'\d+', group)[0])
                record = anchors[term+'-'+src['book'], src['pdf'], number]
                if q['id'] not in record['relatedIds']:
                    record['relatedIds'].append(q['id'])
    for original, lines in [(True, originals), (False, variants)]:
        for line in lines:
            header, prompt, answer, *steps = line.split('|')
            *location, mid, level = header.split()
            term, method = methods[mid]
            if not steps or not all([answer, prompt, *steps]):
                raise ValueError(header)
            if original:
                token, number = location
                book, pdf = BOOKS[token[0]], int(token[1:])
                record = anchors[book, pdf, int(number)]
                if not book.startswith(term) or 'missingSource' in record:
                    raise ValueError(header)
                key = f'{book}-{pdf}-{number}'
                qid = 'S6-' + key
                source = dict(term=term, book=book[3:], pdf=pdf, page=record['printedPages'][0],
                              number=number, kind='original', image=pages[book, pdf]['image'])
                proof = '对照原题与书后参考答案，独立复算。答案 PDF ' + str(record['answers'][0]['pdf'])
            else:
                qid = key = f'S6-review-{term}-{mid}'
                source = dict(term=term, book='enhanced' if term == '6a' else 'adapted', kind='adapted',
                              pdf=None, page=None, number=None)
                proof = '方法配套自编题，独立推导并复算，无原书题号。'
            q = dict(id=qid, sourceKey=key, methodId=mid, groupId=mid, chapter=method['chapter'],
                     source=source, level=int(level), role='practice', checkStage='delayed', title='隔次检查',
                     prompt=prompt.replace('\\n', '\n'), answer=answer, steps=steps, purpose=method['title'],
                     verified=True, provenance=proof, verification=dict(
                         status='verified-original' if original else 'verified-adapted', mathIndependent=True,
                         formulaTranscriptionChecked=True, sourceVisual=original, publisherAnswerChecked=original))
            if mid in ('4-13', '4-14', 'bar-chart'):
                q['studentWorkspace'] = 'drawing'
            if original:
                figure = figures.pop(f'six-figures/{token}-{number}.webp', None)
                if figure:
                    q['diagram'] = 'data:image/webp;base64,' + base64.b64encode(figure.read_bytes()).decode()
                    q['verification']['figureTranscriptionChecked'] = True
                if (token, number) == ('n9', '13'):
                    q['studentWorkspace'] = 'drawing'
                prior = set(record['relatedIds'])
                if prior:
                    q['sourceAliases'] = [old['sourceKey'] for old in bank['terms'][term]['questions']
                                          if old['id'] in prior and old['sourceKey'] != key]
                if (token, number) == ('n8', '2'):
                    # The inherited open-response adaptation uses the exact same givens.
                    q['sourceAliases'] = ['R26-6b-ratio-variation-1']
                record['relatedIds'].append(qid)
                pages[book, pdf].setdefault('reviewedLocations', []).append(dict(
                    id=qid, number=number, subquestion=None, pdfPages=[pdf], printedPages=[source['page']],
                    sourceKey=key, methodIds=[mid], chapter=method['chapter'], formulaAndMathChecked=True,
                    publisherAnswerChecked=True, eligibleForApplication=True))
            bank['terms'][term]['questions'].append(q)
            method['test'].append(qid)
            method['counts']['practice'] += 1
            method['counts']['delayedCheck'] += 1
    if figures:
        raise ValueError(f'Unreferenced figures: {list(figures)}')
    for book, pdf, number, ids in map(json.loads, accepted):
        row = anchors[book, pdf, number]
        if not ids or not set(ids).issubset(row['relatedIds']):
            raise ValueError(ids)
        row['acceptedIds'] = ids
    for book, pdf, number, top, bottom, search in map(json.loads, cards):
        row = anchors[book, pdf, number]
        if not 0 <= top < bottom <= 1600 or 'missingSource' in row:
            raise ValueError((book, pdf, number))
        row.setdefault('scans', []).append(dict(pdf=pdf, image=pages[book, pdf]['image'],
                                                top=top, bottom=bottom, search=search))
    for (book, pdf, number), row in anchors.items():
        if 'missingSource' not in row and [s['pdf'] for s in row.get('scans', [])] != row['pdfPages']:
            raise ValueError((book, pdf, number))
    bank['version'] = inventory['version'] = lock['version']
    write(app / 'flow-content.json', bank)
    write(app / 'flow-inventory.json', inventory)
