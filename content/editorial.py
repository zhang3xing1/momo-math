"""Apply strictly additive teacher notes to the byte-verified December bank."""
import json
from pathlib import Path

PATCHES = Path(__file__).with_name('patches')


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f'Duplicate patch key: {key}')
        result[key] = value
    return result


def fill(record, notes, allowed, label):
    if not notes or not notes.keys() <= allowed:
        raise ValueError(f'{label}: unexpected fields')
    for field, note in notes.items():
        values = note if field == 'pitfalls' else [note]
        if not isinstance(values, list) or not values or not all(
                isinstance(v, str) and v.strip() for v in values):
            raise ValueError(f'{label}: empty or malformed {field}')
        if record.get(field) not in (None, '', []):
            raise ValueError(f'{label}: would replace {field}')
        record[field] = note


def apply_notes(term, patch):
    if patch.keys() != {'methods', 'questions'}:
        raise ValueError('Expected method and question maps')
    methods = {m['id']: m for m in term['methods']}
    questions = {q['id']: q for q in term['questions']}
    for key, notes in patch['methods'].items():
        if notes.keys() != {'guide'}:
            raise ValueError(f'{key}: only guide additions allowed')
        fill(methods[key]['guide'], notes['guide'], {'boundary', 'pitfalls'}, key)
    for key, notes in patch['questions'].items():
        q = questions[key]
        allowed = set()
        if q.get('enabled') is not False:
            allowed.add('purpose')
        if term['id'] in ('7a', '7b') and not q.get('inventoryOnly'):
            allowed.add('difficultyReason')
        fill(q, notes, allowed, key)


def amend(app, lock, read, write, checked):
    bank = read(app / 'flow-content.json')
    for name, digest in lock['patches'].items():
        term = bank['terms'][name.split('.')[0]]
        patch = json.loads(checked(PATCHES, name, digest).read_bytes(), object_pairs_hook=unique)
        files = [(app / f, read(app / f)) for f in term['questionFiles']]
        term['questions'] = [q for _, rows in files for q in rows]
        apply_notes(term, patch)
        del term['questions']
        for path, rows in files:
            write(path, rows)
    bank['version'] = lock['version']
    write(app / 'flow-content.json', bank)
