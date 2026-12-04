"""Run finite TLC checks outside the release tree; no downloads or app data."""
import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('jar', type=Path)
    parser.add_argument('--old-rules', action='store_true')
    args = parser.parse_args()
    jar = args.jar.resolve(strict=True)
    source = Path(__file__).resolve().parent
    jobs = [(cfg.stem, cfg.read_text(), None) for cfg in sorted(source.glob('*.cfg'))]
    if args.old_rules:
        for module, setting, prop in [
            ('Classroom', 'OldRules = TRUE', 'HonestAck'),
            ('Classroom', 'OldRules = TRUE', 'RetryRecognized'),
            ('Classroom', 'OldRules = TRUE', 'NoFalseFresh'),
            ('Allocation', 'LocalKeys = TRUE', 'ValidSnapshot'),
            ('Session', 'GuardEpoch = FALSE', 'Isolation'),
            ('Journal', 'EarlyPublish = TRUE', 'AtomicImport'),
        ]:
            jobs.append((module, f'CONSTANT {setting}\nINIT Init\nNEXT Next\nINVARIANT {prop}\n', prop))
    for module, config, expected in jobs:
        with tempfile.TemporaryDirectory(prefix='momo-tlc-') as temp:
            working = Path(temp)
            shutil.copy(source / f'{module}.tla', working)
            (working / f'{module}.cfg').write_text(config)
            print(f'\n{module}: {expected or "current rules"}', flush=True)
            run = subprocess.run(['java', '-XX:+UseParallelGC', '-cp', str(jar), 'tlc2.TLC',
                                  '-workers', '1', module], cwd=working, text=True,
                                 stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            print(run.stdout, flush=True)
            if expected:
                if run.returncode != 12 or f'Invariant {expected} is violated' not in run.stdout:
                    raise SystemExit(f'Missing expected counterexample: {expected}')
            elif run.returncode or 'Model checking completed. No error has been found.' not in run.stdout:
                raise SystemExit(f'TLC did not finish successfully: {module}')


if __name__ == '__main__':
    main()
