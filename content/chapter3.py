"""Append reviewed sixth-grade exercises after reproducing notes-r1."""
import base64
from editorial import PATCHES

# IDs of earlier versions of the same task, including legacy split questions.
RELATED = {'59-3': 'AX-3-10-1', '64-3': 'AX-3-13-1', '69-17': 'R26-6a-3-18-2',
           '60-21': 'U060-21-1', '73-21': 'U073-21-2'}
CROSS = {'56-13', '72-12', '74-24'}
ANSWERS = [(56, 125), (58, 126), (64, 126), (65, 127), (71, 128), (76, 129), (79, 130)]


def append_chapter(bank, lock, checked):
    term = bank['terms']['6a']
    methods = {m['id']: m for m in term['methods'] if m['chapter'] == 3}
    old = {q['id']: q for q in term['questions']}
    files = {name: checked(PATCHES, name, digest) for name, digest in lock['chapter3'].items()}
    lines = files.pop('6a-ch3.txt').read_text().splitlines()
    seen = set()
    for line in lines:
        if line.startswith('#'):
            continue
        header, prompt, answer, *steps = line.split('|')
        page, number, method, level = header.split()
        pdf = int(page)
        mid = f'3-{int(method):02}'
        m = methods[mid]
        key = f'{page}-{number}'
        qid = 'C3-' + key
        if qid in old or qid in seen or not 56 <= pdf <= 81 or not all([prompt, answer, *steps]) or not steps:
            raise ValueError(header)
        seen.add(qid)
        # Split exercises use the actual page of the part and one shared parent.
        parent = key.rsplit('-', 1)[0] if '-' in number else key
        parent = {'61-21': '60-21', '74-21': '73-21'}.get(parent, parent)
        stage = 'delayed' if pdf >= 72 else 'immediate'
        answer_page = max(a for start, a in ANSWERS if pdf >= start)
        if pdf == 65 and number == '11':
            answer_page = 126
        if key in ('75-25', '79-23', '81-28'):
            answer_page = {'75-25': '128–129', '79-23': '129–130', '81-28': '130–131'}[key]
        q = dict(id=qid, methodId=mid, groupId=mid, chapter=3, level=int(level),
                 role='practice', checkStage=stage, title='综合检查' if stage == 'delayed' else '独立练习',
                 source=dict(book='enhanced', term='6a', pdf=pdf, page=pdf-5, number=number, kind='original',
                             image=f'/book-pages/6a-enhanced-{pdf}.webp'),
                 sourceKey='6a-enhanced-'+key, prompt=prompt.replace('\\n', '\n'), answer=answer,
                 steps=steps, purpose=m['goal'], verified=True,
                 provenance=f'六上增强版原页核对及独立复算，参考答案 PDF {answer_page}',
                 verification=dict(status='verified-original', sourceVisual=True, mathIndependent=True,
                                   formulaTranscriptionChecked=True, publisherAnswerChecked=True))
        if key in CROSS:
            q['sourcePages'] = [pdf, pdf+1]
        if parent in RELATED:
            prior = old[RELATED[parent]]
            q['sourceAliases'] = [prior['sourceKey']]
        figure = files.pop(f'6a-figures/{key}.webp', None)
        if figure:
            q['diagram'] = 'data:image/webp;base64,' + base64.b64encode(figure.read_bytes()).decode()
            q['verification']['figureTranscriptionChecked'] = True
        term['questions'].append(q)
        m['test'].append(qid)
        m['counts']['practice'] += 1
        m['counts']['delayedCheck' if stage == 'delayed' else 'immediatePractice'] += 1
    if files or len(seen) != 142:
        raise ValueError('Unexpected exercise or diagram count')
    bank['version'] = lock['version']


def index_chapter(inventory, term):
    pages = {page['pdf']: page for page in inventory['pages']
             if page['book'] == '6a-enhanced' and 56 <= page['pdf'] <= 81}
    for page in pages.values():
        page['status'] = '第3章原页逐题定位完成；OCR 候选保留原始状态'
        page['reviewedLocations'] = []
    for question in term['questions']:
        source = question['source']
        if source['kind'] != 'original' or source['book'] != 'enhanced' or source['pdf'] not in pages:
            continue
        if question['id'] in (RELATED['59-3'], RELATED['64-3']):
            continue
        pdfs = [69, 70] if question['id'] == 'AX-3-12-1' else question.get('sourcePages', [source['pdf']])
        number, _, part = str(source['number']).split('（')[0].partition('-')
        location = dict(id=question['id'], number=number, subquestion=part or None, chapter=3,
                        printedPages=[pdf-5 for pdf in pdfs], pdfPages=pdfs, sourceKey=question['sourceKey'],
                        methodIds=[question['methodId']], status='原页目视定位，核对题文与所求')
        if question['id'].startswith('C3-'):
            location.update(formulaAndMathChecked=True, publisherAnswerChecked=True)
        if question['id'] == 'C3-78-17':
            location['sourceIssue'] = '印刷字母重复，按书后答案转述首位移至末位的关系。'
        for pdf in pdfs:
            pages[pdf]['reviewedLocations'].append(location)
    for page in pages.values():
        page['reviewedLocations'].sort(key=lambda row: (int(row['number']), int(row['subquestion'] or 0)))
