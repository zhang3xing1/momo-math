"""Produce a source-hashed release without room data or credentials."""
from pathlib import Path
import hashlib
import json
import datetime
import zipfile

app = Path(__file__).resolve().parents[1]
paths = sorted(p for p in app.rglob('*') if p.is_file() and
               not any(x in {'data', 'logs', '__pycache__', 'node_modules'} for x in p.relative_to(app).parts)
               and p.name != 'release-manifest.json')
files = [{'path': p.relative_to(app).as_posix(), 'sha256': hashlib.sha256(p.read_bytes()).hexdigest(), 'bytes': p.stat().st_size} for p in paths]
source_hash = hashlib.sha256(json.dumps(files, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
version = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + source_hash[:12]
manifest = {'version': version, 'sourceSha256': source_hash, 'files': files}
out = app.parent / 'output/releases'
out.mkdir(parents=True, exist_ok=True)
archive = out / (version + '.zip')
with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
    for p in paths: z.write(p, p.relative_to(app).as_posix())
    z.writestr('release-manifest.json', json.dumps(manifest, ensure_ascii=False, indent=2))
(out / 'latest.json').write_text(json.dumps({**manifest, 'archive': str(archive), 'archiveSha256': hashlib.sha256(archive.read_bytes()).hexdigest()}, ensure_ascii=False, indent=2))
print(json.dumps({'version': version, 'sourceSha256': source_hash, 'archive': str(archive), 'files': len(files)}, ensure_ascii=False))
