"""Render only referenced exercise pages. Requires Node, Poppler and Pillow.

Run from any directory. Existing /tmp renders from source verification are
reused when present; use --fresh to render directly from the original PDFs.
"""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument('--fresh', action='store_true')
args = parser.parse_args()
app = Path(__file__).resolve().parents[1]
source_root = app.parent / 'raw/数学资源/一课一练/6 下'
pdfs = {'normal': source_root / '6B数学一课一练普通(新教材).pdf',
        'enhanced': source_root / '6B数学一课一练增强(新教材).pdf'}
catalog = json.loads(subprocess.check_output(
    ['node', '--input-type=module', '-e',
     "import {questions} from './curriculum.mjs'; console.log(JSON.stringify(questions.map(q=>q.source)))"], cwd=app))
unique = {q['image']: q for q in catalog}
out = app / 'public/sources'
out.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(prefix='momo-pages-') as temp:
    for image, q in unique.items():
        book, page = q['book'], q['pdf']
        cache = Path(f'/tmp/momo-{"ordinary" if book == "normal" else "enhanced"}-all-{page:03}.png')
        if args.fresh or not cache.exists():
            cache = Path(temp) / f'{book}-{page}.png'
            subprocess.run(['pdftoppm', '-f', str(page), '-l', str(page), '-scale-to', '1650',
                            '-png', '-singlefile', str(pdfs[book]), str(cache.with_suffix(''))], check=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        Image.open(cache).convert('RGB').save(app / 'public' / image.lstrip('/'), 'WEBP', quality=88, method=6)
print(json.dumps({'pages': len(unique), 'bytes': sum(p.stat().st_size for p in out.glob('*.webp'))}))
