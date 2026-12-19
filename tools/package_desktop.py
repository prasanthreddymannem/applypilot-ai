"""Create starter archives from an explicit allowlist. Run after npm run build."""

import platform
import sys
from hashlib import sha256
from importlib.metadata import distribution
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from start import ASSETS, check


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
    for folder in ("dist", "extension", "migrations", "parser", "docs"):
        for path in (ROOT / folder).rglob("*"):
            if path.is_file() and (
                path.suffix in (".js", ".html", ".css", ".json", ".py", ".md")
                or path.name == "Dockerfile"
            ):
                archive.write(path, path.relative_to(ROOT))
    for lib in ("react", "react-dom", "scheduler", "lucide-react"):
        archive.write(
            ROOT / "node_modules" / lib / "LICENSE", "licenses/" + lib + ".txt"
        )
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
    for name in deps:
        package = distribution(name)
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
