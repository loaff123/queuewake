"""Rebuild a standalone site or deterministic recovery archive from an allowlist."""
import hashlib
from pathlib import Path
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent
WEB = ".nojekyll index.html style.css app.mjs core.mjs io.mjs worker.mjs samples.mjs".split()
FILES = sorted(WEB + (
    "README.md ACCEPTANCE.md REPORT.md requirements.txt runtime.lock release.py "
    "cli.mjs test.mjs benchmark.mjs reference.py simulate.mjs browser.py "
    "examples/surge.json examples/bank.json examples/reversal.json examples/quiet.json examples/broken.json "
    "evidence/demo.json evidence/simulation.json evidence/reference.json "
    "evidence/times.json evidence/scores.json evidence/stress.json").split())


def get(name):
    p = ROOT / name
    if not p.is_file() or p.resolve() != p:
        raise ValueError(name)
    return p.read_bytes()


def stage(dest):
    dest.mkdir(parents=True)
    for name in WEB:
        (dest / name).write_bytes(get(name))


def archive(dest):
    entries = {name: get(name) for name in FILES}
    entries['MANIFEST.sha256'] = ''.join(
        f"{hashlib.sha256(raw).hexdigest()}  {name}\n" for name, raw in entries.items()).encode()
    with ZipFile(dest, 'x', compression=ZIP_DEFLATED) as z:
        for name, raw in entries.items():
            info = ZipInfo('QueueWake/' + name)
            info.external_attr = 0o100644 << 16
            info.create_system = 3
            z.writestr(info, raw, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(hashlib.sha256(dest.read_bytes()).hexdigest(), dest.name)


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--site':
        stage(Path(sys.argv[2]))
    elif len(sys.argv) == 2:
        archive(Path(sys.argv[1]))
    else:
        sys.exit('python release.py QueueWake.zip | --site NEW_DIRECTORY')
