import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from worker_release import digest, guard, release


class ReleaseTests(unittest.TestCase):
    def test_reject_local_files_and_wrong_platform(self):
        for path in ("vendor/bin/start.exe", ".env", "private.key", "vendor/__pycache__/a.pyc",
                     "state/users.db", "../escape", "vendor/x.so", "vendor/.venv/file"):
            with self.subTest(path=path), self.assertRaises(ValueError):
                guard(path, b"")
        guard("parser.py", b'header = b"-----BEGIN OPENSSH PRIVATE KEY-----"')
        for payload in (b"MZ", b"-----BEGIN OPENSSH PRIVATE KEY-----\n", b"-----BEGIN PRIVATE KEY-----", b"gsk_" + b"x" * 22):
            with self.assertRaises(ValueError):
                guard("server.py", payload)

    def test_require_reviewed_content_and_empty_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "candidate"
            (root / "state").mkdir(parents=True)
            expected = {"server.py": digest(b"")}
            self.assertRaises(ValueError, release, root, expected)
            code = root / "server.py"
            code.write_bytes(b"changed")
            self.assertRaises(ValueError, release, root, expected)
            code.write_bytes(b"")
            extra = root / "extra.txt"
            extra.touch()
            self.assertRaises(ValueError, release, root, expected)
            extra.rename(root / "state" / "record")
            self.assertRaises(ValueError, release, root, expected)
            self.assertFalse(root.with_suffix(".zip").exists())
