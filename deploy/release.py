"""Build and exercise a local candidate from a clean Git tree. Never deploy."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TAG = 'v2026.12.04-226cd5681a34'
BASELINE = '226cd5681a344eb17a325185972db1bbfd5acd9e579f7b9040d4071a26b8b74c'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT).decode().strip()


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def verify_archive(archive, source, dest):
    files = [{'path': p.relative_to(source).as_posix(), 'bytes': p.stat().st_size, 'sha256': digest(p)}
             for p in sorted(source.rglob('*')) if p.is_file()]
    checksum = hashlib.sha256(json.dumps(files, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    with zipfile.ZipFile(archive) as z:
        manifest = json.loads(z.read('release-manifest.json'))
        require(manifest['version'] == archive.stem and archive.stem.endswith('-' + checksum[:12]), 'Bad version')
        require(manifest['files'] == files and manifest['sourceSha256'] == checksum, 'Manifest mismatch')
        require(sorted(z.namelist()) == sorted([i['path'] for i in files] + ['release-manifest.json']), 'ZIP paths differ')
        z.extractall(dest)
    for item in files:
        require(digest(dest / item['path']) == item['sha256'], 'ZIP mismatch: ' + item['path'])
    return {'version': manifest['version'], 'sourceSha256': checksum, 'files': len(files), 'archiveSha256': digest(archive)}


def release(work, baseline, out):
    ref = 'refs/tags/' + TAG if baseline else 'HEAD'
    commit = git('rev-parse', '--verify', ref + '^{commit}')
    require(not git('status', '--porcelain', '--', 'app', 'deploy', 'content', 'docs/compat'), 'Commit pending changes first')
    paths = git('ls-tree', '-rz', commit, '--', 'app').strip('\0').split('\0')
    for entry in paths:
        mode, name = entry.split('\t', 1)
        p = Path(name)
        require(mode.startswith(('100644 ', '100755 ')) and not {'data', 'logs', 'node_modules', '__pycache__'}.intersection(p.parts)
                and not p.name.startswith(('.env', 'FLOW-')) and p.name != 'release-manifest.json'
                and p.suffix.lower() not in {'.key', '.pem', '.zip', '.tmp', '.log'}, 'Unexpected release input: ' + name)
    env = {**os.environ, 'DATA_DIR': str(work / 'scratch'), 'HOST': '127.0.0.1'}
    env.pop('APP_VERSION', None)

    def run(*args, cwd=ROOT):
        subprocess.run(args, cwd=cwd, env=env, check=True)

    source, dest = work / 'app', work / 'extracted'
    run('git', 'archive', '-o', work / 'tree.tar', commit, 'app')
    run('tar', '-xf', work / 'tree.tar', '-C', work)
    require(len(paths) == sum(p.is_file() for p in source.rglob('*')), 'Git export differs from tree')
    run(sys.executable, '-B', source / 'scripts/package_release.py')
    archive, = (work / 'output/releases').glob('*.zip')
    report = dict(commit=commit, **verify_archive(archive, source, dest))
    if baseline:
        require(report['sourceSha256'] == BASELINE and report['files'] == 4657, 'Incorrect baseline')
    mode = ['--baseline'] if baseline else []
    run(sys.executable, '-B', 'content/bank.py', 'verify', '--app', dest, *mode)
    run('node', 'deploy/accept.mjs', dest, *mode)
    if not baseline:
        run('npm', 'run', 'check', cwd=dest)
        run('npm', 'test', cwd=dest)
        run('node', 'docs/compat/check.mjs', dest)
    if out:
        out.mkdir(mode=0o700)
        shutil.copyfile(archive, out / archive.name)
        require(digest(out / archive.name) == report['archiveSha256'], 'Copy failed')
        (out / 'receipt.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline', action='store_true', help='Reproduce historical source only, without candidate tests')
    parser.add_argument('--out', type=Path, help='Keep ZIP and receipt in a new directory outside the checkout')
    args = parser.parse_args()
    if args.out and (args.out.exists() or args.out.resolve().is_relative_to(ROOT)):
        parser.error('Use a new external directory')
    with tempfile.TemporaryDirectory(prefix='momo-release-') as tmp:
        release(Path(tmp), args.baseline, args.out)
