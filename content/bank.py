"""Rebuild the reviewed six-book release without writing to the delivery archive."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from editorial import amend
from chapter3 import append_chapter, index_chapter
from six import append_six

ROOT = Path(__file__).resolve().parents[1]
JOINT = Path('七八年级全册可用/联合')
RECEIPT = JOINT / '证据/联合候选/输入.json'
SOURCE = JOINT / '构建源'
FILES = ('flow-content.json', 'flow-inventory.json', 'upper-bank.json', 'assessment-bank.json')
TREES = ('flow-books', 'public/assets', 'public/book-pages', 'public/sources')
METHOD = '17-angle-sum-difference-construction'
WITHDRAWN = {f'7b-adapted-{METHOD}-ind-{i}' for i in [1, 2]}
LESSON = '7b-normal-pdf90-q8'
TERMS = ('7a', '7b', '8a', '8b')


def read(path):
    return json.loads(path.read_bytes())


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes((json.dumps(data, ensure_ascii=False, indent=2) + '\n').encode())


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def checked(root, path, digest):
    file = (root / path).resolve(strict=True)
    require(file.is_relative_to(root) and sha(file) == digest, f'Input changed: {path}')
    return file


def fingerprint(root, folders, files=()):
    paths = [root / name for name in files]
    for folder in folders:
        for file in (root / folder).rglob('*'):
            require(not file.is_symlink(), f'Unexpected symlink: {file}')
            if file.is_file() and file.name != '.DS_Store' and '__pycache__' not in file.parts:
                paths.append(file)
    digest = hashlib.sha256()
    for file in sorted(paths, key=lambda p: p.relative_to(root).parts):
        require(not file.is_symlink(), f'Unexpected symlink: {file}')
        digest.update(f'{sha(file)}  {file.relative_to(root).as_posix()}\n'.encode())
    return {'count': len(paths), 'sha256': digest.hexdigest()}


def verify(app, lock):
    actual = fingerprint(app, TREES, FILES)
    require(actual == lock['runtime'], f'Runtime content changed: {actual}')
    data = read(app / 'flow-content.json')
    require(data['version'] == lock['version'], 'Wrong content version')
    counts = {}
    for tid, term in data['terms'].items():
        questions = (q for name in term.get('questionFiles', []) for q in read(app / name))
        ids = [q['id'] for q in term.get('questions', questions)]
        require(len(ids) == len(set(ids)) and not WITHDRAWN.intersection(ids), tid + ' invalid IDs')
        if tid == '7b':
            method = next(m for m in term['methods'] if m['id'] == METHOD)
            require(LESSON in ids and method['lessonQuestionIds'] == [LESSON]
                    and method['test'] == method['delayedCheck'] == [], 'Withdrawal changed')
        counts[tid] = [len(term['methods']), len(ids)]
    require(counts == lock['counts'], f'Counts changed: {counts}')
    print(json.dumps({'terms': counts, 'runtime': actual}))


def inputs(archive, lock):
    # Original receipts contain absolute paths. Rebase only the part under output/.
    receipt = read(checked(archive, RECEIPT, lock['receiptSha256']))
    source = archive / SOURCE
    require(fingerprint(source, ['.']) == lock['source'], 'Joint build source changed')
    base = checked(source, 'work/app/flow-content.json', receipt['base']['sha256'])
    require(not receipt['blockers'] and list(receipt['packages']) == ['6b', *TERMS], 'Invalid receipt')
    for term in TERMS:
        index = receipt['indexes'][term]
        root = archive / JOINT.parent / term
        checked(root, '交付索引.json', index['sha256'])
        for name, digest in index['checkedFiles'].items():
            checked(root, name, digest)
    packages = []
    for term, row in receipt['packages'].items():
        file = checked(archive, row['path'].split('/output/', 1)[1], row['sha256'])
        package = read(file)
        require(list(package['content']['terms']) == [term]
                and package['packageVersion'] == row['packageVersion'], term + ' inconsistent package')
        for asset in package['assets']:
            checked(file.parent, asset['path'], asset['sha256'])
        packages.extend(['--package', f"{file}={row['sha256']}"])
    print('Verified joint build source, receipt, indexes, contracts, packages and assets.', flush=True)
    return source, base, packages


def withdraw(term):
    rows = term['questions']
    require({q['id'] for q in rows} >= WITHDRAWN | {LESSON}, 'Expected original IDs missing')
    term['questions'] = [q for q in rows if q['id'] not in WITHDRAWN]
    method = next(m for m in term['methods'] if m['id'] == METHOD)
    require(method['lessonQuestionIds'] == [LESSON], 'Unexpected lesson')
    method.update(primaryPairing={'teach': LESSON}, test=[], delayedCheck=[],
                  pairing={'methodId': METHOD, 'teach': [LESSON], 'practice': [], 'delayed': []},
                  counts={'teach': 1, 'practice': 0, 'immediatePractice': 0, 'delayedCheck': 0, 'diagnostic': 0},
                  currentLessonPlan={'methodId': METHOD, 'roles': {'teach': LESSON}},
                  coverageStatus='讲题可用，暂无独立即时练习或隔次检查题', pairingReadiness='lecture-only')


def split(app, lock):
    data = read(app / 'flow-content.json')
    withdraw(data['terms']['7b'])
    data['version'] += '-skip-7b17-r1'
    extensions = {'data:image/png;base64': 'png', 'data:image/svg+xml;base64': 'svg'}
    for tid in TERMS:
        term = data['terms'][tid]
        rows = term.pop('questions')
        term['questionFiles'] = []
        for q in rows:
            if (q.get('diagram') or '').startswith('data:'):
                header, value = q.pop('diagram').split(',', 1)
                digest = hashlib.sha256(base64.b64decode(value, validate=True)).hexdigest()
                filename = f'{digest}.{extensions[header]}'
                checked(app / 'public/assets', filename, digest)
                q['studentDiagramAsset'] = filename
        for start in range(0, len(rows), 180):
            name = f'flow-books/{tid}/{1 + start // 180:02}.json'
            write(app / name, rows[start:start + 180])
            term['questionFiles'].append(name)
    write(app / 'flow-content.json', data)
    verify(app, lock)


def build(source, base, packages, lock, destination):
    with tempfile.TemporaryDirectory(prefix='momo-content-') as temp:
        candidate = Path(temp).resolve() / 'candidate'
        work = source / 'work'
        subprocess.run([sys.executable, '-B', source / 'tools/content_pipeline.py', 'integrate',
                        '--quarantine', '--input', base, '--resource-root', work / 'app/public',
                        '--app', work / 'app', '--preview', work / 'preview', '--out', candidate,
                        *packages], check=True)
        app = candidate / 'app'
        checked(app, 'flow-content.json', lock['jointAppSha256'])
        checked(candidate, 'preview/content.json', lock['jointPreviewSha256'])
        split(app, read(Path(__file__).with_name('baseline.lock.json')))
        if 'patches' in lock:
            previous = read(Path(__file__).with_name('notes-r1.lock.json')) if 'chapter3' in lock else lock
            amend(app, previous, read, write, checked)
            if 'chapter3' in lock:
                verify(app, previous)
                data = read(app / 'flow-content.json')
                chapter_lock = read(Path(__file__).with_name('chapter3.lock.json')) if 'six' in lock else lock
                require(chapter_lock['chapter3'] == lock['chapter3'], 'Chapter 3 inputs changed')
                append_chapter(data, chapter_lock, checked)
                write(app / 'flow-content.json', data)
                inventory = read(app / 'flow-inventory.json')
                index_chapter(inventory, data['terms']['6a'])
                write(app / 'flow-inventory.json', inventory)
                if 'six' in lock:
                    verify(app, chapter_lock)
                    append_six(app, lock, checked, read, write)
            verify(app, lock)
        if destination:
            destination.mkdir(exist_ok=False)
            for name in FILES:
                shutil.copy2(app / name, destination / name)
            for name in TREES:
                shutil.copytree(app / name, destination / name)
            verify(destination, lock)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['verify', 'check', 'build'])
    parser.add_argument('--baseline', action='store_true', help='Use the original December content lock')
    parser.add_argument('--archive', type=Path, default=ROOT / 'output')
    parser.add_argument('--app', type=Path, default=ROOT / 'app')
    parser.add_argument('--out', type=Path, help='New external directory for rebuilt content only')
    args = parser.parse_args()
    archive = args.archive.resolve()
    if args.out and (args.action != 'build' or args.out.exists() or
                     any(args.out.resolve().is_relative_to(p) for p in [ROOT, archive])):
        parser.error('--out requires build and a new directory outside the repository and archive')
    lock = read(Path(__file__).with_name('baseline.lock.json' if args.baseline else 'bank.lock.json'))
    if args.action == 'verify':
        verify(args.app.resolve(), lock)
    else:
        recipe = inputs(archive, lock)
        if args.action == 'build':
            build(*recipe, lock, args.out)


if __name__ == '__main__':
    main()
