"""Build searchable, explicitly unverified whole-book inventory and source images."""
import argparse
import hashlib
import io
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from grade7_content import APP, ROOT, PACKAGE, BASE, OWNERS, read, write, apply_known_source_relations

# Bounds visually rechecked in books/*/pages. Covers are not exercises/answers.
BOUNDS = {
    '7a-normal': (7, 173, 175, 205, '7a-normal'),
    '7a-enhanced': (6, 126, None, None, '7a-enhanced'),
    '7b-normal': (5, 170, 171, 220, '7b'),
    '7b-enhanced': (4, 138, 140, 187, '7b'),
}

def ocr_pages(book, owner):
    result = {}
    for directory in [BASE / '核验', PACKAGE / 'books' / owner]:
        for p in sorted(directory.rglob('*.jsonl')):
            if directory == BASE / '核验' and p.name != book + '-ocr.jsonl':
                continue
            if directory != BASE / '核验' and owner == '7a-normal' and p.name != 'full-ocr.jsonl':
                continue
            if directory != BASE / '核验' and owner == '7a-enhanced' and p.name not in ['exercises-tail-ocr.jsonl', 'full-ocr.jsonl']:
                continue
            if owner == '7b' and book not in str(p):
                continue
            for line in p.read_text().splitlines():
                row = json.loads(line)
                result[row['pdfPage']] = row
    return result

def candidates_for(book, owner):
    p = PACKAGE / 'books' / owner / ('ocr-candidates.json' if owner == '7b' else 'items.json')
    if not p.exists():
        return []
    d = read(p)
    if isinstance(d, list):
        rows = d
    else:
        rows = d.get('candidates', [])
        if not rows:
            rows = d.get('items', [])
    return [r for r in rows if r.get('bookId') == book and r.get('prompt') is None]

def locators_for(book, owner):
    directory = PACKAGE / 'books' / owner
    if owner in ['7a-normal', '7a-enhanced']:
        complete = directory / 'visual-index-full.json'
        rows = read(complete)['items'] if complete.exists() else [q for p in sorted(directory.glob('visual-index-ch*.json')) for q in read(p)['items']]
    elif owner == '7b':
        rows = read(directory / 'items.json') if (directory / 'items.json').exists() else []
    else:
        rows = []
    indexed = {q['id']: q for q in rows if q.get('bookId') == book}
    # Classification supplements are locator annotations, never publishing inputs.
    classification = PACKAGE / 'books' / (book + '-classification') / 'classifications.json'
    if classification.exists():
        annotations = read(classification)
        if isinstance(annotations, dict):
            annotations = annotations['items']
        for annotation in annotations:
            assert annotation['id'] in indexed, (book, annotation['id'])
            prior = indexed[annotation['id']]
            assert annotation.get('methodClassificationStatus') == 'visually_classified_not_math_verified'
            evidence = annotation.get('classificationEvidence', {})
            assert evidence.get('reason') and set(evidence['pdfPages']).issubset(set(prior['pdfPages'] + prior.get('parentPdfPages', []))), annotation['id']
            for key in ['methodTags', 'methodIds', 'domainRestrictions', 'methodClassificationStatus',
                        'classificationEvidence', 'figureReview', 'classificationGap', 'sourceLocatorIssue']:
                if key in annotation:
                    prior[key] = annotation[key]
            if prior.get('methodTags') or prior.get('methodIds'):
                prior.pop('methodClassificationGap', None)
    for contributor in OWNERS:
        for q in read(PACKAGE / 'books' / contributor / 'verified-items.json'):
            if q.get('bookId') != book or q['source']['kind'] != 'original':
                continue
            previous = indexed.get(q['id'], {})
            indexed[q['id']] = {**previous, **q,
                'verification': {**previous.get('verification', {}), **q['verification']},
                'eligibleForApplication': not q.get('inventoryOnly', False), 'linkedVerifiedId': q['id']}
            if previous.get('chapter') is not None:
                # A review exercise can use an earlier method. The book's chapter
                # and the enabled method's chapter are different dimensions.
                indexed[q['id']]['chapter'] = previous['chapter']
                indexed[q['id']]['methodChapter'] = q['chapter']
        quarantined = PACKAGE / 'books' / contributor / 'quarantined-items.json'
        if quarantined.exists():
            data = read(quarantined)
            for q in data if isinstance(data, list) else data['items']:
                if q.get('bookId') != book:
                    continue
                previous = indexed.get(q['id'], {})
                indexed[q['id']] = {**previous, **q,
                    'verification': {**previous.get('verification', {}), **q.get('verification', {})},
                    'eligibleForApplication': False, 'linkedQuarantineId': q['id']}
    return [apply_known_source_relations(r) for r in indexed.values() if r.get('verification', {}).get('locatorVisual') or r.get('verification', {}).get('sourceVisual')]

def locator_sections(book, owner):
    """Return the manually counted sections without treating OCR as a denominator."""
    directory = PACKAGE / 'books' / owner
    if owner == '7b':
        sections = read(directory / 'index-statistics.json')['books'][book].get('chapters', [])
        complete = len(sections) == 5 and all(s['completeLocatorIndex'] for s in sections)
    else:
        full = directory / 'visual-index-full.json'
        if full.exists():
            data = read(full)
            stats = data['statistics']
            chapters = stats.get('byChapter', data.get('byChapter', []))
            sections = list(chapters.values()) if isinstance(chapters, dict) else chapters
            complete = stats.get('completeLocatorIndex', False)
        else:
            sections = [read(p)['statistics'] for p in sorted(directory.glob('visual-index-ch*.json'))]
            complete = False
    return sections, complete

def render_page(task):
    pdf, page, dest = task
    if dest.exists():
        return
    from PIL import Image
    image = subprocess.run(['pdftoppm', '-f', str(page), '-l', str(page), '-singlefile', '-scale-to', '1600', '-png', str(pdf)], check=True, capture_output=True).stdout
    with Image.open(io.BytesIO(image)) as im:
        im.convert('RGB').save(dest, 'WEBP', quality=85)

def build(render=False):
    inventory = read(APP / 'flow-inventory.json')
    inventory['pages'] = [p for p in inventory['pages'] if not p['book'].startswith('7')]
    inventory['books'] = [b for b in inventory['books'] if not b['id'].startswith('7')]
    books = {b['id']: b for b in read(BASE / '来源清单.json')['books']}
    tasks = []
    assets = APP / 'public/book-pages'
    published_ids = {q['id'] for t in read(APP / 'flow-content.json')['terms'].values() for q in t['questions']}
    assets.mkdir(exist_ok=True)
    for book, (start, end, answer_start, answer_end, owner) in BOUNDS.items():
        manifest = books[book]
        pdf = Path(manifest['path'])
        assert hashlib.sha256(pdf.read_bytes()).hexdigest() == manifest['sha256'], book
        source_pages = ocr_pages(book, owner)
        candidates = candidates_for(book, owner)
        locators = locators_for(book, owner)
        sections, locator_complete = locator_sections(book, owner)
        locator_pages = {p for s in sections for p in s.get('pdfPages', [])}
        if locator_complete:
            assert locator_pages == set(range(start, end + 1)), book
        term = book[:2]
        for page in range(start, end + 1):
            row = source_pages.get(page)
            if row is None:
                raise ValueError(f'Missing OCR search page {book}:{page}')
            text = '\n'.join(line['text'] for line in row['lines'])
            entries = []
            for c in candidates:
                pages = c.get('pdfPages') or [c.get('pdfPage')]
                if page not in pages:
                    continue
                entries.append({'id': c['id'], 'numberCandidate': c.get('number', c.get('numberCandidate')), 'text': c.get('ocrCandidate', ''),
                    'status': '未逐题核验；候选不参与出题', 'suggestedMethodIds': [],
                    'verifiedMethodIds': [], 'linkedQuestionIds': c.get('linkedVerifiedIds', []),
                    'subquestionCandidates': c.get('subquestionCandidates', []), 'sourceKey': None})
            image = f'/book-pages/{book}-{page}.webp'
            inventory['pages'].append({'id': f'{book}-p{page}', 'book': book, 'term': term, 'pdf': page,
                'image': image, 'text': text, 'candidates': entries,
                'status': '题号与小问已定位；题文、方法和数学核验状态逐项标记' if page in locator_pages else 'OCR检索页；题级定位待完成',
                'locatorReviewed': page in locator_pages,
                'printedPageCandidate': str(page - manifest['exercisePageOffset']),
                'printedPageVerified': False, 'exerciseRegion': True,
                'currentRoutePage': page <= {'7a-normal':106, '7a-enhanced':83, '7b-normal':28, '7b-enhanced':21}[book]})
            inventory['pages'][-1]['reviewedLocations'] = [{
                'id': q['id'], 'number': q['number'], 'subquestion': q.get('subquestion'),
                'chapter': q.get('chapter'),
                'printedPages': q.get('printedPages', []),
                'pdfPages': q['pdfPages'], 'sourceKey': q['sourceKey'],
                'methodIds': q.get('methodIds', []), 'methodTags': q.get('methodTags', []),
                'classificationReason': q.get('classificationEvidence', {}).get('reason'),
                'classificationGap': q.get('classificationGap', q.get('methodClassificationGap')),
                'domainRestrictions': q.get('domainRestrictions'),
                'figureReview': q.get('figureReview'),
                'sourceIssue': q.get('issue', q.get('conflict', q.get('sourceAmbiguity', {}).get('issue'))),
                'teacherOnly': q.get('teacherOnly', False),
                'formulaAndMathChecked': bool(q['verification'].get('sourceVisual') and q['verification'].get('mathIndependent')),
                'eligibleForApplication': q['id'] in published_ids,
                'publisherAnswerChecked': q['verification'].get('publisherAnswerChecked', False),
                'status': q['verification']['status'],
            } for q in locators if page in q.get('pdfPages', [])]
            tasks.append((pdf, page, assets / f'{book}-{page}.webp'))
        inventory['books'].append({'id': book, 'title': manifest['title'], 'term': term,
            'sha256': manifest['sha256'], 'totalPdfPages': manifest['totalPdfPages'],
            'exercisePdfStart': start, 'exercisePdfEnd': end, 'pagesIndexed': end - start + 1,
            'answerPdfStart': answer_start, 'answerPdfEnd': answer_end,
            'separateAnswerBook': '7a-enhanced-answer' if book == '7a-enhanced' else None,
            'candidateCount': len(candidates), 'completeQuestionIndex': False,
            'completeLocatorIndex': locator_complete,
            'visualLocatedUnits': len(locators),
            'sourceQuestionCoverage': sum(bool(q['verification'].get('sourceVisual') and q['verification'].get('mathIndependent') and q['verification'].get('publisherAnswerChecked') and not q.get('linkedQuarantineId') and not q.get('sourceAmbiguity') and q['verification'].get('publisherComparison') != 'conflict') for q in locators)/len(locators) if locator_complete and locators else None})
    if render:
        with ThreadPoolExecutor(max_workers=4) as executor:
            list(executor.map(render_page, tasks))
    inventory['version'] = 'grade7-whole-book-search-2026-11-30'
    inventory['status'] = '全书习题页检索与人工逐题定位清单；定位、公式转写和数学核验分别标记。只有独立核验题进入出题库，OCR候选数不是全书题数。第14、16—18章及跨范围综合卷不在当前教学路线。'
    write(APP / 'flow-inventory.json', inventory)
    write(PACKAGE / 'integration/inventory-statistics.json', {
        'newExercisePages': len(tasks), 'imagesPresent': sum(dest.exists() for _, _, dest in tasks),
        'books': [b for b in inventory['books'] if b['id'].startswith('7')],
        'fullQuestionIndexComplete': False,
        'fullLocatorIndexComplete': all(b['completeLocatorIndex'] for b in inventory['books'] if b['id'].startswith('7')),
    })
    print(json.dumps({'newExercisePages': len(tasks), 'candidates': sum(b['candidateCount'] for b in inventory['books'] if b['id'].startswith('7'))}, ensure_ascii=False))

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--render', action='store_true')
    build(parser.parse_args().render)
