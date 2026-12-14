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


class EditorialTests(unittest.TestCase):
    def test_only_fill_missing_teacher_text(self):
        from editorial import apply_notes
        guide = {'boundary': '原范围'}
        q = {'id': 'q', 'enabled': False, 'difficultyReason': None}
        term = {'id': '7b', 'methods': [{'id': 'm', 'guide': guide}], 'questions': [q]}
        apply_notes(term, {'methods': {'m': {'guide': {'pitfalls': ['不能把非负写成正数']}}},
                           'questions': {'q': {'difficultyReason': '需辨别端点是否包含零'}}})
        self.assertEqual(guide['boundary'], '原范围')
        self.assertEqual(q['difficultyReason'], '需辨别端点是否包含零')
        self.assertFalse(q['enabled'])
        for notes in [{'enabled': True}, {'level': 2}, {'purpose': '改用途'}, {'difficultyReason': '覆盖'}]:
            with self.assertRaises(ValueError):
                apply_notes(term, {'questions': {'q': notes}, 'methods': {}})
        for notes in [{'boundary': '覆盖'}, {'steps': ['改步骤']}, {'pitfalls': []}]:
            with self.assertRaises(ValueError):
                apply_notes(term, {'methods': {'m': {'guide': notes}}, 'questions': {}})

    def test_no_duplicate_keys(self):
        import json
        from editorial import unique
        with self.assertRaises(ValueError):
            json.loads('{"q":1,"q":2}', object_pairs_hook=unique)
