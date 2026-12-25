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

WINDOWS = {
    "Windows-ARM64": ("aarch64", "8499027486706f43a068b484e8ff22cc2eafe84d9207da46de848832544ff404"),
    "Windows-x64": ("x86_64", "4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f"),
}


def resources(root):
    # Keep local notes, backups and stale build outputs outside release packages.
    yield from (
        "extension/" + name for name in
        ("agent.js", "tasks.js", "tools.js", "prepare.js", "boards.js", "detector.js", "manifest.json", "panel.css", "panel.html", "panel.js", "worker.js")
    )
    yield from ("resume_nlp.py", "requirements-layout.txt", "parser/parse.py", "migrations/env.py")
    yield from ("migrations/versions/m%d.py" % n for n in (1, 2, 3, 4, 5, 6))
    yield from ("requirements-mail.txt","QUICKSTART.md","inbox.py", "discovery.py", "onboarding.py", "requirements-gemini.txt", "docs/SPEC.md")
    yield from ("docs/" + name + ".md" for name in (
        "01-understand", "02-design", "03-m0", "04-m1", "05-m2", "06-m3",
        "07-m4", "08-extension", "09-desktop", "10-testing", "11-review", "12-release",
        "13-automation", "15-agent",
    ))
    yield from ("docs/images/" + name + ".png" for name in
                ("bank", "fit", "import", "reuse", "extension"))
    yield "dist/index.html"
    html = (root / "dist/index.html").read_text(encoding="utf-8")
    assets = re.findall(r'(?:src|href)="/(assets/index-[\w-]+\.(?:js|css))"', html)
    if sorted(Path(a).suffix for a in assets) != [".css", ".js"]:
        raise ValueError("Review changed frontend bundle layout before packaging")
    yield from ("dist/" + asset for asset in assets)


def files(archive, target="Starter"):
    launcher = "Start ApplyPilot.cmd"
    if target in WINDOWS:
        arch, digest = WINDOWS[target]
        template = (ROOT / "tools/windows-bootstrap.cmd").read_text(encoding="ascii")
        archive.writestr(launcher, template.replace("@ARCH@", arch).replace("@DIGEST@", digest).replace("\n", "\r\n"))
    else:
        archive.write(ROOT / launcher, launcher)
    for name in (
        "bank.py",
        "applications.py",
        "matching.py",
        "screening.py",
        "pairing.py",
        "planner.py",
        "run.py",
        "start.py",
        "requirements.txt",
        "requirements-search.txt",
        "README.md",
        "LICENSE",
    ):
        archive.write(ROOT / name, name)
    for name in resources(ROOT):
        archive.write(ROOT / name, name)
    notices = ["MiniLM and tokenizer | Apache-2.0 | see LICENSE and docs/03-m0.md",
               "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2"]
    for lib in ("react", "react-dom", "scheduler", "lucide-react", "vite"):
        info = json.loads((ROOT / "node_modules" / lib / "package.json").read_bytes())
        notices.append(f"{lib} {info['version']} | licenses/{lib}.txt | https://www.npmjs.com/package/{lib}")
        archive.write(
            ROOT / "node_modules" / lib / ("LICENSE.md" if lib == "vite" else "LICENSE"), "licenses/" + lib + ".txt"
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


SCREENSHOTS = {
    "bank.png": "a149d3e462f0d6f1362d4a3101b926843244e68b2962581ccc17bbd69a836cb8",
    "extension.png": "cd0d99f64333a85aec27b34559ea4b54d26259b6169b98ec14bf0d8f91331555",
    "fit.png": "323b7ea01cf7772f4c77cb460091d55588b2652f2296ac8283444818884463ea",
    "import.png": "608a9cec6b4cfeb8d93827d157d6484f4b5a6d35c2def0c283a2d6d2cb2798a7",
    "reuse.png": "2887cddc49c1318a3414f5f8e8a3cf46b4027933757e35cb698b3ea8c0523fa6",
}


def check_content(name, data):
    if name.startswith("models/"):
        expected = ASSETS[Path(name).name][1]
    elif name.startswith("docs/images/"):
        expected = SCREENSHOTS[Path(name).name]
    else:
        text = data.decode("utf-8")
        if name == "inbox.py":
            # Gmail's literal current-user endpoint resembles a macOS home path.
            text = text.replace('"https://gmail.googleapis.com/gmail/v1/users/me/messages"', '""')
        if re.search(
            r"(?i)-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:github_pat_|gh[pousr]_)[\w-]{24,}"
            r"|AKIA[A-Z0-9]{16}|https?://[^\s/@]+:[^\s/@]+@"
            r"|(?<![\w-])(?:api[_-]?key|password|access_token|client_secret)[\"']?\s*[:=]\s*[\"'][^\s\"']{8,}[\"']"
            r"|(?:[a-z]:[\\/]+users[\\/]+|/(?:home|Users)/)[\w.-]+[/\\]"
            r"|\"schema_version\"\s*:\s*\d+\s*,\s*\"records\"\s*:\s*\{",
            text,
        ):
            raise ValueError(f"Review potentially private content in {name}")
        return
    if sha256(data).hexdigest() != expected:
        raise ValueError(f"Unreviewed binary in {name}")


def verify_preview(out):
    checksums = []
    common = None
    for target in ("Starter", *WINDOWS):
        path = out / f"ApplyPilot-{target}.zip"
        with ZipFile(path) as archive:
            names = archive.namelist()
            expected = set(resources(ROOT)) | {
                "bank.py", "applications.py", "matching.py", "screening.py",
                "pairing.py", "planner.py", "run.py", "start.py", "Start ApplyPilot.cmd",
                "requirements.txt", "requirements-search.txt", "README.md", "LICENSE",
                "licenses/assets.txt", "licenses/react.txt", "licenses/react-dom.txt",
                "licenses/scheduler.txt", "licenses/vite.txt", "licenses/lucide-react.txt",
                "models/mini.onnx", "models/tokenizer.json",
            }
            if set(names) != expected or len(names) != len(expected) or archive.testzip():
                raise ValueError(f"Review archive contents: {path}")
            digests = {n: sha256(archive.read(n)).hexdigest() for n in names}
            for name in names:
                check_content(name, archive.read(name))
            for n in names:
                if n.startswith("licenses/") and len(archive.read(n)) < 100:
                    raise ValueError(n)
            cmd = archive.read("Start ApplyPilot.cmd").decode("ascii")
            if target in WINDOWS and not all(v in cmd for v in WINDOWS[target]):
                raise ValueError(target)
            digests.pop("Start ApplyPilot.cmd")
            if common is not None and common != digests:
                raise ValueError("Inconsistent shared package contents")
            common = digests
        checksums.append(f"{sha256(path.read_bytes()).hexdigest()}  {path.name}\n")
    (out / "SHA256SUMS.txt").write_bytes("".join(checksums).encode("ascii"))


if __name__ == "__main__":
    preview = "--preview" in sys.argv or "--daily" in sys.argv
    out = ROOT / ("build/daily" if "--daily" in sys.argv else "build/v0.1.0" if preview else "build")
    out.mkdir(exist_ok=True, parents=True)
    targets = ["Starter", *WINDOWS] if preview else ["Starter"]
    if not preview and "--windows-arm64" in sys.argv:
        targets.append("Windows-ARM64")
    for suffix in targets:
        dest = out / f"ApplyPilot-{suffix}.zip"
        with ZipFile(
            dest.with_suffix(".tmp"), "w", ZIP_DEFLATED, compresslevel=4
        ) as archive:
            files(archive, suffix if preview else "Starter")
            if not preview and suffix == "Windows-ARM64":
                runtime(archive)
        dest.with_suffix(".tmp").replace(dest)
        print(dest.name, dest.stat().st_size, flush=True)
    if preview:
        verify_preview(out)
        if "--daily" in sys.argv:
            extension=out/"ApplyPilot-Chrome.zip"
            with ZipFile(extension,"w",ZIP_DEFLATED) as archive:
                for name in resources(ROOT):
                    if name.startswith("extension/"):
                        archive.write(ROOT/name,Path(name).name)
                archive.write(ROOT/"LICENSE","LICENSE")
            with ZipFile(extension) as archive:
                if archive.testzip() or "manifest.json" not in archive.namelist():
                    raise ValueError("Invalid Chrome ZIP")
                for name in archive.namelist():
                    check_content(name,archive.read(name))
            with (out/"SHA256SUMS.txt").open("ab") as sums:
                sums.write(f"{sha256(extension.read_bytes()).hexdigest()}  {extension.name}\n".encode("ascii"))
