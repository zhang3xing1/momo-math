"""Make an offline review prototype. No server, student data or third-party modules."""
import base64
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SOURCE = ROOT / 'output/六上168题_分类与教学'
OUTPUT = ROOT / 'output/专题副本设计/一元一次方程副本.html'


def read(file):
    return json.loads(file.read_text(encoding='utf-8'))


def image(file):
    mime = 'svg+xml' if file.suffix == '.svg' else file.suffix[1:]
    return 'data:image/' + mime + ';base64,' + base64.b64encode(file.read_bytes()).decode('ascii')


def build():
    book = read(SOURCE / '分类数据.json')
    spec = read(HERE / 'stages.json')
    questions = {q['id']: q for q in book['questions']}
    assert spec['source'] == book['source'] and len(spec['stages']) == 12
    seen = set()
    for n, stage in enumerate(spec['stages'], 1):
        assert stage['number'] == n
        stage['tasks'] = []
        for role in ('example', 'practice', 'challenge'):
            key = stage[role]
            assert key not in seen, key
            seen.add(key)
            q = questions[key]
            task = {k: q[k] for k in ('id', 'first', 'trap', 'check', 'note', 'title')}
            task.update(pic=image(SOURCE / q['image']), answer=image(SOURCE / '逐题解析' / (key + '.webp')))
            stage['tasks'].append(task)
    spec.update(logo=image(ROOT / 'app/public/favicon.svg'), pet=image(ROOT / 'app/public/game/pet-collie.png'))
    template = (HERE / 'preview.html').read_text(encoding='utf-8')
    for name in ('style.css', 'island.js', 'preview.js'):
        template = template.replace('@@' + name + '@@', (HERE / name).read_text(encoding='utf-8'))
    payload = json.dumps(spec, ensure_ascii=False).replace('</', '<' + chr(92) + '/')
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(template.replace('@@data@@', payload), encoding='utf-8')
    print(OUTPUT, len(seen), 'questions')


if __name__ == '__main__':
    build()
