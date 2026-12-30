"""Verify the AppSail import tree before publishing a local release candidate."""
import hashlib
import re
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
SOURCES = "server evidence graph graph_reader groq_client llm_store observatory worker_state pg_worker catalyst_worker".split()
SECRET = re.compile(rb"-----BEGIN [A-Z ]*PRIVATE KEY-----(?=$|[\sA-Za-z0-9+/\\])|(?:gsk_|GOCSPX-|xsmtpsib-)[A-Za-z0-9_-]{16,}")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def guard(name, data):
    path = Path(name)
    if (path.is_absolute() or ":" in name or "\\" in name or ".." in path.parts
            or any(part in {".env", ".venv", ".git", "__pycache__"} or part.startswith(".env.") for part in path.parts)
            or path.suffix.lower() in {".pyc", ".exe", ".dll", ".key", ".pfx", ".sqlite", ".db"}
            or (path.suffix.lower() == ".pem" and name != "vendor/certifi/cacert.pem")
            or data.startswith(b"MZ") or SECRET.search(data)):
        raise ValueError("Forbidden file or credential in release")
    if name.endswith(".so") and (data[:6] != b"\x7fELF\x02\x01" or data[18:20] != b"\x3e\x00"):
        raise ValueError("Expected Linux x86-64 library")


def contents(wheels):
    pins = (ROOT / "scripts/catalyst-linux.txt").read_text().splitlines()
    hashes = {pin.split("--hash=sha256:")[1] for pin in pins}
    expected = {s + ".py": digest((ROOT / "agents" / (s + ".py")).read_bytes()) for s in SOURCES}
    for wheel in wheels.glob("*.whl"):
        hashes.remove(digest(wheel.read_bytes()))
        with ZipFile(wheel) as z:
            for name in z.namelist():
                # pip stages console commands separately. Only the import tree is deployed.
                if name.endswith("/") or ".data/scripts/" in name:
                    continue
                key = "vendor/" + name
                if key in expected:
                    raise ValueError("Overlapping package paths")
                if name.endswith(".dist-info/RECORD"):
                    # pip rewrites the installation inventory and adds two metadata files.
                    expected[key] = None
                    expected[key[:-6] + "INSTALLER"] = digest(b"pip\n")
                    expected[key[:-6] + "REQUESTED"] = digest(b"")
                else:
                    expected[key] = digest(z.read(name))
    if hashes:
        raise ValueError("Missing locked wheels")
    return expected


def release(root, expected):
    state = root / "state"
    if not state.is_dir() or any(state.iterdir()):
        raise ValueError("Empty state directory required")
    files = {}
    for path in root.rglob("*"):
        name = path.relative_to(root).as_posix()
        if path.is_symlink() or path.is_junction():
            raise ValueError("Links are not permitted")
        if path.is_dir():
            if path != state and not any(k.startswith(name + "/") for k in expected):
                raise ValueError("Unexpected directory")
            continue
        data = path.read_bytes()
        if name not in expected or expected[name] not in (None, digest(data)):
            raise ValueError("Unexpected file or changed content")
        guard(name, data)
        files[name] = data
    if expected.keys() != files.keys():
        raise ValueError("Incomplete worker")
    archive = root.with_suffix(".zip")
    with ZipFile(archive, "x", ZIP_DEFLATED) as z:
        z.mkdir("state/")
        for name in sorted(files):
            z.writestr(name, files[name])
    with ZipFile(archive) as z:
        if z.testzip() is not None:
            raise ValueError("Corrupt candidate")
    print("Candidate only:", archive.stat().st_size, "bytes, SHA256", digest(archive.read_bytes()))


if __name__ == "__main__":
    release(Path(sys.argv[1]), contents(Path(sys.argv[2])))
