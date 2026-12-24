"""Fetch only pinned runtime assets. Nothing under data or models is published."""
from pathlib import Path
from hashlib import file_digest
from subprocess import run
from zipfile import ZipFile
from concurrent.futures import ThreadPoolExecutor
import os, shutil, sys

def fetch(spec):
    dest, url, expected = spec
    path = Path(dest)
    path.parent.mkdir(parents=True, exist_ok=True)
    def verified(p):
        if not p.is_file():
            return False
        with p.open('rb') as stream:
            return file_digest(stream, "sha256").hexdigest() == expected.lower()
    if verified(path):
        return path
    temp = path.with_suffix(path.suffix + ".part")
    cache = os.getenv("DDOPS_ASSET_CACHE")
    if cache and verified(Path(cache) / path):
        shutil.copyfile(Path(cache) / path, temp)
    else:
        print("Fetching", dest, flush=True)
        run(["curl.exe" if os.name=="nt" else "curl", "-fsSL", "--proto", "=https", "--proto-redir", "=https",
             "--connect-timeout", "30", "--max-time", "900", "--retry", "3", url, "-o", str(temp)], check=True)
    if not verified(temp):
        raise ValueError("Checksum mismatch for " + dest)
    temp.replace(path)
    return path

encoder = "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/"
files = [
    ("data/action-graph/neo4j-community.zip","https://dist.neo4j.org/neo4j-community-5.26.35-windows.zip","7CCDCE8EA5FF70E424AFC33F9595180D4D6853C54DD1D38FF11E4479A114D867"),
    ("data/action-metrics/prom.zip","https://github.com/prometheus/prometheus/releases/download/v3.13.7/prometheus-3.13.7.windows-amd64.zip","425A8F6ABE9C251F3534803B45DB1AF59BDA57449E2C294DF3250B78085546A8"),
    ("models/qwen.gguf","https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf","74A4DA8C9FDBCD15BD1F6D01D621410D31C6FC00986F5EB687824E7B93D7A9DB")
]
for name, sha in {
    "config.json":"7135149F7CFFA1A573466C6E4D8423ED73B62FD2332C575BF738A0D033F70DF7",
    "tokenizer_config.json":"9261E7D79B44C8195C1CADA2B453E55B00AEB81E907A6664974B4D7776172AB3",
    "tokenizer.json":"DA0E79933B9ED51798A3AE27893D3C5FA4A201126CEF75586296DF9B4D2C62A0",
    "onnx/model_quantized.onnx":"AFDB6F1A0E45B715D0BB9B11772F032C399BABD23BFC31FED1C170AFC848BDB1"
}.items():
    files.append(("models/minilm/"+name,encoder+name,sha))
if sys.argv[1:] == ["--encoder-only"]:
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(fetch, (f for f in files if f[0].startswith("models/minilm/"))))
    sys.exit(0)
with ThreadPoolExecutor(3) as pool:
    archives = list(pool.map(fetch, files))[:2]
for archive in archives:
    marker = archive.with_suffix('.ready')
    if not marker.exists():
        with ZipFile(archive) as package:
            package.extractall(archive.parent)
        marker.touch()
run(["javac", "-proc:none", "-cp", "data/action-graph/neo4j-community-5.26.35/lib/*",
     "-d", "data/action-graph", "scripts/SignalProjection.java"], check=True)

