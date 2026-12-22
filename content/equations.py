"""Assemble the 36 selected exercises and answers, outside the public static tree."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'output/六上168题_分类与教学'
SPEC = ROOT / 'docs/topic-dungeon/stages.json'
DEST = ROOT / 'app/dungeon'


def assemble():
    book = json.loads((SOURCE / '分类数据.json').read_bytes())
    spec = json.loads(SPEC.read_bytes())
    questions = {q['id']: q for q in book['questions']}
    if spec['source'] != book['source'] or len(spec['stages']) != 12:
        raise ValueError('Unexpected source or topic count')
    files = {}
    for index, stage in enumerate(spec['stages'], 1):
        if index != stage['number']:
            raise ValueError('Invalid stage order')
        stage['tasks'] = []
        for role in ['example', 'practice', 'challenge']:
            key = stage[role]
            q = questions[key]
            if q['image'] != f'题图/{key}.png' or f'images/{key}.png' in files:
                raise ValueError(f'Duplicate or incorrect image: {key}')
            stage['tasks'].append({k: q[k] for k in ('id', 'title', 'first', 'trap', 'check', 'note')})
            files[f'images/{key}.png'] = (SOURCE / q['image']).read_bytes()
            files[f'images/{key}.webp'] = (SOURCE / '逐题解析' / f'{key}.webp').read_bytes()
    files['pack.json'] = (json.dumps(spec, ensure_ascii=False, indent=2) + '\n').encode()
    return files


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true', help='Write files instead of verifying them')
    args = parser.parse_args()
    output = assemble()
    for name, data in output.items():
        path = DEST / name
        if args.write:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        elif path.read_bytes() != data:
            raise ValueError(f'Unexpected content: {name}')
    if {p.relative_to(DEST).as_posix() for p in DEST.rglob('*') if p.is_file()} != set(output):
        raise ValueError('Unexpected files in the equations release')
    print('Verified 12 stages, 36 questions and 36 answers')
