import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from worker_release import digest, guard, release


class ReleaseTests(unittest.TestCase):
    def test_runtime_pins_match_audited_wheels(self):
        root = Path(__file__).resolve().parents[1]
        locked = set()
        for line in (root / "scripts/catalyst-linux.txt").read_text().splitlines():
            self.assertRegex(line, r"^[\w.-]+==[\w.+-]+ --hash=sha256:[0-9a-f]{64}$")
            locked.add(line.split()[0])
        for component in ("agents", "collector", "graph"):
            for pin in (root / component / "requirements.txt").read_text().splitlines():
                # Azure Key Vault is optional on local installs and absent from AppSail.
                if component == "agents" and pin.partition("==")[0] in {"azure-identity", "azure-keyvault-secrets"}:
                    continue
                with self.subTest(component=component, pin=pin):
                    self.assertIn(pin.replace("psycopg[binary]", "psycopg"), locked)
                    if pin.startswith("psycopg[binary]"):
                        self.assertIn(pin.replace("psycopg[binary]", "psycopg-binary"), locked)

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
