"""Create starter archives from an explicit allowlist. Run after npm run build."""

import platform
import json
import re
import sys
from hashlib import sha256
from importlib.metadata import distribution
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from start import ASSETS, check


def resources(root):
    # Keep local notes, backups and stale build outputs outside release packages.
    yield from (
        "extension/" + name for name in
        ("detector.js", "manifest.json", "panel.css", "panel.html", "panel.js", "worker.js")
    )
    yield from ("parser/Dockerfile", "parser/parse.py", "migrations/env.py")
    yield from ("migrations/versions/m%d.py" % n for n in (1, 2, 3))
    yield from ("docs/" + name + ".md" for name in (
        "01-understand", "02-design", "03-m0", "04-m1", "05-m2", "06-m3",
        "07-m4", "08-extension", "09-desktop", "10-testing", "11-review",
    ))
    yield from ("docs/images/" + name + ".png" for name in
                ("bank", "fit", "import", "reuse", "extension"))
    yield "dist/index.html"
    html = (root / "dist/index.html").read_text(encoding="utf-8")
    assets = re.findall(r'(?:src|href)="/(assets/index-[\w-]+\.(?:js|css))"', html)
    if sorted(Path(a).suffix for a in assets) != [".css", ".js"]:
        raise ValueError("Review changed frontend bundle layout before packaging")
    yield from ("dist/" + asset for asset in assets)


def files(archive):
    for name in (
        "bank.py",
        "applications.py",
        "matching.py",
        "screening.py",
        "pairing.py",
        "run.py",
        "start.py",
        "requirements.txt",
        "requirements-search.txt",
        "Start ApplyPilot.cmd",
        "README.md",
        "LICENSE",
    ):
        archive.write(ROOT / name, name)
    for name in resources(ROOT):
        archive.write(ROOT / name, name)
    notices = ["MiniLM and tokenizer | Apache-2.0 | see LICENSE and docs/03-m0.md",
               "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2"]
    for lib in ("react", "react-dom", "scheduler", "lucide-react"):
        info = json.loads((ROOT / "node_modules" / lib / "package.json").read_bytes())
        notices.append(f"{lib} {info['version']} | licenses/{lib}.txt | https://www.npmjs.com/package/{lib}")
        archive.write(
            ROOT / "node_modules" / lib / "LICENSE", "licenses/" + lib + ".txt"
        )
    archive.writestr("licenses/assets.txt", "\n".join(notices) + "\n")
    for name, (_, digest) in ASSETS.items():
        path = next(
            p
            for p in (ROOT / "models" / name, ROOT / ".venv" / name)
            if check(p, digest)
        )
        archive.write(path, "models/" + name)


def runtime(archive):
    if (
        platform.machine() != "ARM64"
        or sys.platform != "win32"
        or sys.version_info[:2] != (3, 12)
    ):
        sys.exit("Build the portable ARM64 runtime on Windows ARM64 with Python 3.12.")
    python = ROOT / ".venv/python-3.12.9-embed-arm64.zip"
    if (
        sha256(python.read_bytes()).hexdigest()
        != "c7d4d2a8e7e36263f34659b1cf70e7691f0572da3e4d4e583b3334555d978877"
    ):
        sys.exit("Unexpected Python runtime digest")
    with ZipFile(python) as bundle:
        for name in bundle.namelist():
            if name != "python312._pth":
                archive.writestr("runtime/" + name, bundle.read(name))
    archive.writestr("runtime/python312._pth", "python312.zip\n.\n..\n")
    deps = [
        "fastapi",
        "starlette",
        "annotated-doc",
        "anyio",
        "idna",
        "typing-extensions",
        "typing-inspection",
        "uvicorn",
        "click",
        "colorama",
        "h11",
        "sqlalchemy",
        "alembic",
        "Mako",
        "MarkupSafe",
        "argon2-cffi",
        "argon2-cffi-bindings",
        "cffi",
        "pycparser",
        "pydantic",
        "pydantic-core",
        "annotated-types",
        "numpy",
        "onnxruntime",
        "protobuf",
        "packaging",
        "flatbuffers",
        "tokenizers",
        "huggingface-hub",
        "certifi",
        "filelock",
        "fsspec",
        "httpx",
        "httpcore",
        "pyyaml",
        "tqdm",
        "opentelemetry-api",
    ]
    inventory = [
        "CPython 3.12.9 | runtime/LICENSE.txt | https://www.python.org/downloads/release/python-3129/",
        "Unmodified certifi and tqdm sources are included under runtime/certifi and runtime/tqdm.",
        "Their MPL-2.0 terms are at https://www.mozilla.org/MPL/2.0/ and source archives at the links below.",
        "Tokenizers uses Apache-2.0 (see root LICENSE).",
    ]
    for name in deps:
        package = distribution(name)
        notices = []
        for file in package.files or []:
            if (
                ".." in file.parts
                or "__pycache__" in file.parts
                or file.suffix == ".pyc"
            ):
                continue
            source = Path(package.locate_file(file)).resolve()
            if not source.is_relative_to(ROOT / ".venv") or not source.is_file():
                raise ValueError(f"Unexpected wheel entry {file}")
            archive.write(source, "runtime/" + file.as_posix())
            if re.search("licen[sc]e|copying|notice", file.name, re.I):
                notices.append("runtime/" + file.as_posix())
        if not notices and name != "tokenizers":
            raise ValueError(f"Review missing license for {name}")
        inventory.append(f"{name} {package.version} | https://pypi.org/project/{name}/{package.version}/#files | "
                         + (", ".join(notices) or "LICENSE"))
    archive.writestr("licenses/runtime.txt", "\n".join(inventory) + "\n")


if __name__ == "__main__":
    out = ROOT / "build"
    out.mkdir(exist_ok=True)
    targets = ["Starter"]
    if "--windows-arm64" in sys.argv:
        targets.append("Windows-ARM64")
    for suffix in targets:
        dest = out / f"ApplyPilot-{suffix}.zip"
        with ZipFile(
            dest.with_suffix(".tmp"), "w", ZIP_DEFLATED, compresslevel=4
        ) as archive:
            files(archive)
            if suffix == "Windows-ARM64":
                runtime(archive)
        dest.with_suffix(".tmp").replace(dest)
        print(dest.name, dest.stat().st_size, flush=True)
