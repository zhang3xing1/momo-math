import tempfile
import unittest
from pathlib import Path

from bank import LESSON, METHOD, WITHDRAWN, checked, fingerprint, withdraw


class BankTests(unittest.TestCase):
    def test_withdraw_only_exercises(self):
        method = {'id': METHOD, 'lessonQuestionIds': [LESSON], 'test': list(WITHDRAWN)}
        term = {'methods': [method], 'questions': [{'id': q} for q in [LESSON, *WITHDRAWN, 'other']]}
        withdraw(term)
        self.assertEqual([q['id'] for q in term['questions']], [LESSON, 'other'])
        self.assertEqual(method['primaryPairing'], {'teach': LESSON})
        self.assertEqual(method['test'], [])
        self.assertEqual(method['delayedCheck'], [])
        self.assertEqual(method['pairingReadiness'], 'lecture-only')
        with self.assertRaises(ValueError):
            withdraw(term)

    def test_detect_changed_added_and_renamed_files(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            shard = root / '01.json'
            shard.write_bytes(b'[]')
            baseline = fingerprint(root, ['.'])
            shard.write_bytes(b'[{}]')
            self.assertNotEqual(baseline, fingerprint(root, ['.']))
            shard.write_bytes(b'[]')
            extra = root / '02.json'
            extra.write_bytes(b'[]')
            self.assertNotEqual(baseline, fingerprint(root, ['.']))
            shard.unlink()
            self.assertNotEqual(baseline, fingerprint(root, ['.']))
            with self.assertRaises(ValueError):
                checked(root, '02.json', '0' * 64)
            with self.assertRaises(ValueError):
                checked(root, '../', '0' * 64)
