"""Rebuild the reviewed grade-seven release without reading any learner data.

Source materials, including uncertain OCR, live in output. Only explicitly reviewed
question records may enter flow-content.json. The legacy catalogs are preserved.
"""
import argparse
import copy
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / 'app'
PACKAGE = ROOT / 'output/七年级题库实施_2026-11-30'
BASE = ROOT / 'output/七年级知识点整理_2026-11-30'
OWNERS = ['7a-normal', '7a-enhanced', '7b', 'route-supplements', 'factor-supplements', '7a-enhanced/variant-supplements', 'final-route-supplements', 'normal-route-supplements']
VERSION = 'grade7-local-reviewed-2026-11-30'

def read(path):
    return json.loads(path.read_text())

def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, indent=2) + '\n'
    temp = path.with_suffix(path.suffix + '.tmp')
    temp.write_text(text)
    temp.replace(path)

def records(path, keys=('items', 'questions', 'methods')):
    if not path.exists():
        return []
    data = read(path)
    if isinstance(data, list):
        return data
    for key in keys:
        if key in data:
            return data[key]
    raise ValueError(f'Unrecognized records: {path}')

SOURCE_RELATIONS = records(PACKAGE / 'integration/source-relations.json', ('groups',))

def apply_known_source_relations(question):
    """Retain locator identity while linking explicitly reviewed repeated sources."""
    for group in SOURCE_RELATIONS:
        if question['id'] not in group['memberIds']:
            continue
        question['sourceAliases'] = sorted(set(question.get('sourceAliases', [])) |
            set(group['sourceKeys']) | {question['sourceKey']})
        question['sourceKey'] = group['canonicalSourceKey']
        question['sourceAliases'] = [key for key in question['sourceAliases'] if key != question['sourceKey']]
        question['exposureGroup'] = group['id']
        question['duplicateGroupId'] = group['id']
        question['duplicateOf'] = None if question['id'] == group['canonicalId'] else group['canonicalId']
        question['duplicateRelationStatus'] = group['status']
        question['duplicateEvidence'] = 'integration/source-relations.json'
    return question

def apply_sixlower_delayed(data):
    """Append explicitly authored checks without relabelling inherited sources."""
    additions = records(PACKAGE / 'books/6b-delayed/verified-items.json')
    term = data['terms']['6b']
    ids = {q['id'] for q in additions}
    term['questions'] = [q for q in term['questions'] if q['id'] not in ids]
    term['questions'].extend(copy.deepcopy(additions))
    for method in term['methods']:
        delayed = [q for q in additions if q['methodId'] == method['id']]
        if not delayed:
            continue
        assert method['chapter'] in [8, 9]
        questions = [q for q in term['questions'] if q['methodId'] == method['id']]
        method['test'] = [q['id'] for q in questions if q['role'] == 'practice' and q.get('checkStage') != 'delayed']
        method['delayedCheck'] = [q['id'] for q in delayed]
        method['counts'] = {r: sum(q['role'] == r for q in questions) for r in ['teach', 'practice', 'diagnostic']}
        method['counts'].update(immediatePractice=len(method['test']), delayedCheck=len(delayed))
        method['primaryPairing'] = dict(teach=method['teach'][0],practice=method['test'][0],delayed=delayed[0]['id'])
        method['inheritedSourceRechecked'] = False
        method['delayedSourceStatus'] = '本轮新编隔次题；原讲练来源仍为继承状态'
    return data

# Textual readiness was not previously a writable teaching node. Map concrete
# prerequisite methods where an owning catalog already exists; keep other readiness
# wording visible rather than silently marking it taught.
READINESS = {
    '代数式与有理数运算': [('6a', '2-01'), ('6a', '1-06')],
    '一元一次方程': [('6a', '3-04')],
    '乘方含义': [('6a', '1-05')],
    '有理数大小比较': [('6a', '1-01')],
    '数轴': [('6a', '1-01')],
    '数量关系建模': [('6a', '3-05')],
    '二元一次方程组': [('6b', 'system-elimination')],
}

def apply_grade7(data, require_complete=False):
    legacy = copy.deepcopy({key: data['terms'][key] for key in ['6a', '6b']})
    baseline = read(BASE / '知识点目录.json')
    raw_methods = {m['id']: copy.deepcopy(m) for m in baseline['methods'] if m['term'] in ['7a', '7b']}
    questions = []
    pairings = {}
    variants = {}
    for owner in OWNERS:
        directory = PACKAGE / 'books' / owner
        for m in records(directory / 'method-supplements.json'):
            mid = m.get('id', m.get('methodId'))
            raw_methods[mid] = {**raw_methods.get(mid, {}), **m, 'id': mid}
        for pairing in records(directory / 'pairings.json', ('pairings', 'methods', 'items')):
            pairings[pairing['methodId']] = copy.deepcopy(pairing)
        for pairing in records(directory / 'additional-pairings.json', ('pairings', 'methods', 'items')):
            variants.setdefault(pairing['methodId'], []).append(copy.deepcopy(pairing))
        inputs = records(directory / 'verified-items.json')
        if require_complete and not inputs:
            raise ValueError(f'No reviewed questions for {owner}')
        questions.extend(copy.deepcopy(inputs))
    for term in ['7a', '7b']:
        route = [r for r in baseline['route'] if r['term'] == term]
        data['terms'][term] = {
            'id': term, 'title': '七年级上' if term == '7a' else '七年级下',
            'subtitle': '逐题核验后启用；全书索引中的其他章节不自动进入本阶段',
            'chapterOrder': [r['chapter'] for r in route],
            'chapters': [{'id': r['chapter'], 'title': r['title']} for r in route],
            'levels': copy.deepcopy(data['terms']['6b']['levels']), 'methods': [], 'questions': [],
        }
    for m in raw_methods.values():
        term = m.get('term') or ('7b' if m['id'].startswith('15-') else '7a')
        chapter = int(m.get('chapter', m['id'].split('-')[0]))
        assert chapter in data['terms'][term]['chapterOrder'], m['id']
        principle = m.get('principle', m.get('concept'))
        assert principle, m['id']
        steps = m.get('steps', [])
        guide = m.get('guide', {})
        ready = m.get('independentCheck', '独立选择方法、执行、解释，并记录所需提示。')
        mapped = {
            **m, 'term': term, 'chapter': chapter, 'concept': principle,
            'goal': ready, 'difficulty': m.get('difficulty', 2), 'enabled': m.get('enabled', True),
            'defaultInRoute': m.get('defaultInRoute', True), 'fullBookReviewed': False,
            'requiresTaughtPrerequisites': True, 'taught': None, 'mastered': None,
            'commonErrors': m.get('pitfalls', []),
            'guide': {
                'when': guide.get('when', m.get('guideWhen', m.get('when', m.get('applicability', m['title'])))),
                'principle': principle,
                'steps': guide.get('steps', steps),
                'pitfalls': guide.get('pitfalls', m.get('pitfalls', [])),
                'boundary': guide.get('boundary', m.get('guideBoundary', m.get('conditions', '核对定义域、符号、整数及情境限制；每题限制另列。'))),
                'purpose': ready,
            },
        }
        if len(mapped['guide']['steps']) < 2:
            mapped['guide']['steps'] = [principle] + mapped['guide']['steps'] + ['将结果带回原条件核对，并说明方法成立的理由。']
        data['terms'][term]['methods'].append(mapped)
    lookup = {(term, m['id']): m for term, t in data['terms'].items() for m in t['methods']}
    for term in ['7a', '7b']:
        t = data['terms'][term]
        for m in t['methods']:
            refs = []
            for prerequisite in m.get('prerequisites', []):
                if (term, prerequisite) in lookup:
                    refs.append({'term': term, 'id': prerequisite})
                elif prerequisite.startswith('6b:'):
                    refs.append({'term': '6b', 'id': prerequisite[3:]})
                elif prerequisite.startswith(('6a:', '7a:', '7b:')):
                    owner, identifier = prerequisite.split(':', 1)
                    refs.append({'term': owner, 'id': identifier})
                elif ('7a', prerequisite) in lookup:
                    refs.append({'term': '7a', 'id': prerequisite})
                elif ('7b', prerequisite) in lookup:
                    refs.append({'term': '7b', 'id': prerequisite})
                else:
                    if prerequisite not in READINESS:
                        raise ValueError(f'Unresolved prerequisite: {m["id"]}: {prerequisite}')
                    refs.extend({'term': t, 'id': i} for t, i in READINESS[prerequisite])
            m['prerequisiteRefs'] = list({(r['term'], r['id']): r for r in refs}.values())
            for r in m['prerequisiteRefs']:
                assert (r['term'], r['id']) in lookup, (m['id'], r)
        pending = sorted(t['methods'], key=lambda m: (m['chapter'], int(m['id'].split('-')[1])))
        ordered = []
        while pending:
            available = next((m for m in pending if all(r['term'] != term or any(x['id'] == r['id'] for x in ordered) for r in m['prerequisiteRefs'])), None)
            if available is None:
                raise ValueError('Cyclic grade-seven prerequisites')
            pending.remove(available)
            ordered.append(available)
        t['methods'] = ordered
        for i, m in enumerate(ordered):
            m['routePosition'] = i + 1
    # Also detect cross-term cycles; a later-chapter extension must not make a
    # prerequisite chain impossible to satisfy in either catalog.
    visited, active = set(), set()
    def visit(key):
        if key in active:
            raise ValueError(f'Cyclic cross-term prerequisite: {key}')
        if key in visited:
            return
        active.add(key)
        m = lookup[key]
        refs = m.get('prerequisiteRefs')
        if refs is None:
            refs = [{'term': key[0], 'id': p} for p in m.get('prerequisites', []) if (key[0], p) in lookup]
        for r in refs:
            visit((r['term'], r['id']))
        active.remove(key)
        visited.add(key)
    for key in lookup:
        visit(key)
    ids = set()
    fingerprint_keys = {}
    rejected = []
    for q in questions:
        verification = q.get('verification', {})
        if q.get('inventoryOnly'):
            rejected.append({'id': q.get('id'), 'reason': 'duplicate source kept in inventory only'})
            continue
        if q.get('verified') is not True or verification.get('mathIndependent') is not True:
            rejected.append({'id': q.get('id'), 'reason': 'not explicitly independently checked'})
            continue
        source = q['source']
        if source['kind'] == 'original' and verification.get('sourceVisual') is not True:
            rejected.append({'id': q['id'], 'reason': 'original source not visually checked'})
            continue
        if verification.get('status') in ['quarantined', 'conflict', 'blocked']:
            rejected.append({'id': q['id'], 'reason': 'quarantined'})
            continue
        term = source['term']
        assert term in ['7a', '7b'], q['id']
        assert q['id'] not in ids, q['id']
        ids.add(q['id'])
        assert (term, q['methodId']) in lookup, q['id']
        assert q['role'] in ['teach', 'practice', 'diagnostic'], q['id']
        assert q.get('prompt') and q.get('answer') and q.get('steps') and q.get('sourceKey'), q['id']
        assert q['level'] in [1, 2, 3, 4], q['id']
        q.setdefault('methodIds', [q['methodId']])
        q.setdefault('exposureGroup', q.get('parentQuestionKey', q['sourceKey']))
        apply_known_source_relations(q)
        aliases = {q['sourceKey'], *q.get('sourceAliases', [])}
        # Earlier source inventories used both colon and hyphen separators. Keep
        # both spellings so a rebuilt catalog still recognizes saved exposures.
        for key in list(aliases):
            aliases.add(re.sub(r'^(7[ab]-(?:normal|enhanced)):pdf(\d+):q', r'\1-pdf\2-q', key))
            aliases.add(re.sub(r'^(7[ab]-(?:normal|enhanced))-pdf(\d+)-q', r'\1:pdf\2:q', key))
        q['sourceAliases'] = sorted(aliases - {q['sourceKey']})
        q['exposurePageKeys'] = sorted({f'page:{match[1]}:{match[2]}' for key in aliases
            if (match := re.match(r'^(7[ab]-(?:normal|enhanced))[-:]pdf(\d+)[-:]q', key))}) if source['kind'] == 'original' else []
        # Reference pages for a new adaptation are not its original source pages.
        q['sourcePages'] = q.get('pdfPages', [source.get('pdf')]) if source['kind'] == 'original' else []
        if source['kind'] == 'original':
            source['image'] = f"/book-pages/{term}-{source['book']}-{source['pdf']}.webp"
        assert all((term, mid) in lookup for mid in q['methodIds']), q['id']
        q.setdefault('purpose', lookup[(term, q['methodId'])]['goal'])
        q.setdefault('hint', q['steps'][0])
        q.setdefault('assessmentType', '讲解示范' if q['role'] == 'teach' else '隔次检查' if q.get('checkStage') == 'delayed' else '独立检查')
        q.setdefault('diagram', None)
        q.setdefault('figure', None)
        q.setdefault('table', None)
        # Identical complete prompts + figures share a key even if printed twice.
        fingerprint = hashlib.sha256(json.dumps([q['prompt'], q['diagram'], q['figure'], q['table']], ensure_ascii=False, sort_keys=True).encode()).hexdigest()
        if fingerprint in fingerprint_keys:
            q['sourceAliases'] = sorted(set(q.get('sourceAliases', []) + [q['sourceKey']]))
            q['duplicateOf'] = fingerprint_keys[fingerprint]['id']
            q['sourceKey'] = fingerprint_keys[fingerprint]['sourceKey']
        else:
            fingerprint_keys[fingerprint] = q
        data['terms'][term]['questions'].append(q)
    for term in ['7a', '7b']:
        t = data['terms'][term]
        for m in t['methods']:
            qs = [q for q in t['questions'] if q['methodId'] == m['id']]
            m['teach'] = [q['id'] for q in qs if q['role'] == 'teach']
            m['test'] = [q['id'] for q in qs if q['role'] == 'practice' and q.get('checkStage') != 'delayed']
            m['delayedCheck'] = [q['id'] for q in qs if q.get('checkStage') == 'delayed']
            m['initialCheck'] = [q['id'] for q in qs if q['role'] == 'diagnostic']
            pairing = pairings.get(m['id'], {})
            m['primaryPairing'] = {}
            for role, key in [('teach', 'teach'), ('practice', 'test'), ('delayed', 'delayedCheck')]:
                explicit = pairing.get(role, [])
                if isinstance(explicit, str):
                    explicit = [explicit]
                if explicit:
                    assert all(qid in m[key] for qid in explicit), (m['id'], role, explicit, m[key])
                    m[key] = explicit + [qid for qid in m[key] if qid not in explicit]
                m['primaryPairing'][role] = m[key][0] if m[key] else None
            primary = [q for q in qs if q['id'] in m['primaryPairing'].values()]
            if m['enabled'] and len(primary) == 3:
                assert len({q['exposureGroup'] for q in primary}) == 3, f'Same-parent teaching triple: {m["id"]}'
                assert len({q['sourceKey'] for q in primary}) == 3, f'Duplicate teaching triple: {m["id"]}'
            m['counts'] = {role: sum(q['role'] == role for q in qs) for role in ['teach', 'practice', 'diagnostic']}
            m['counts']['immediatePractice'] = len(m['test'])
            m['counts']['delayedCheck'] = len(m['delayedCheck'])
            missing = [name for name, key in [('讲题', 'teach'), ('独立练题', 'test'), ('隔次检查', 'delayedCheck')] if not m[key]]
            m['pairing'] = pairing
            m['additionalPairings'] = variants.get(m['id'], [])
            for variant in m['additionalPairings']:
                selected = []
                for role in ['teach', 'practice', 'delayed']:
                    qid = variant[role]
                    matches = [q for q in qs if q['id'] == qid]
                    assert len(matches) == 1, (m['id'],variant.get('variantId'),role,qid)
                    selected.extend(matches)
                    assert matches[0]['role'] == ('teach' if role == 'teach' else 'practice')
                    assert (matches[0].get('checkStage') == 'delayed') == (role == 'delayed')
                assert len({q['sourceKey'] for q in selected}) == len({q['exposureGroup'] for q in selected}) == 3, variant
            m['roleGap'] = '、'.join(missing) + '待补核验题' if missing else None
            m['originalOnlyComplete'] = len(primary) == 3 and all(q['source']['kind'] == 'original' for q in primary)
            m['sourceTripleGap'] = None if m['originalOnlyComplete'] else '原题的讲题、独立练题、隔次检查尚未全部配齐；配套改编单独标注。'
            m['gap'] = '；'.join(dict.fromkeys(str(x) for x in [m.get('gap'), pairing.get('gap'), m['roleGap'], m['sourceTripleGap']] if x)) or None
            if m.get('overviewOnly') or not m['enabled']:
                m['coverageStatus'] = '概要节点；不参与出卷，具体分支分别核验'
                m['sourceTripleGap'] = None
                m['gap'] = pairing.get('gap') or '概要节点不配题；请进入拆分后的具体方法。'
            else:
                m['coverageStatus'] = '当前三角色已配套；不代表全书变式穷尽' if not missing else '当前方法存在配题缺口'
            m['guide']['exampleId'] = m['teach'][0] if m['teach'] else None
    assert {key: data['terms'][key] for key in legacy} == legacy, 'Legacy catalog unexpectedly changed'
    data = apply_sixlower_delayed(data)
    data['version'] = VERSION
    data['teachingRoute'] = [{'term': r['term'], 'chapter': r['chapter'], 'title': r['title']} for r in baseline['route']]
    data['grade7SourceStatus'] = {'fullBookReviewed': False, 'sixLowerSourceRechecked': False, 'materialPackage': str(PACKAGE.relative_to(ROOT))}
    write(PACKAGE / 'integration/rejected-items.json', rejected)
    return data

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--require-inputs', action='store_true')
    parser.add_argument('--output', type=Path, default=APP / 'flow-content.json')
    args = parser.parse_args()
    data = apply_grade7(read(APP / 'flow-content.json'), args.require_inputs)
    write(args.output, data)
    print(json.dumps({term: {'methods': len(t['methods']), 'questions': len(t['questions'])} for term, t in data['terms'].items()}, ensure_ascii=False))
