"""First-run setup for source checkouts and the Python starter package."""

import hashlib
import os
import shutil
import subprocess
import sys
import urllib.request
import venv
from pathlib import Path
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parent
VENV = ROOT / ".venv"
PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
ASSETS = {
    "mini.onnx": (
        "onnx/model_qint8_arm64.onnx",
        "4278337fd0ff3c68bfb6291042cad8ab363e1d9fbc43dcb499fe91c871902474",
    ),
    "tokenizer.json": (
        "tokenizer.json",
        "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037",
    ),
}


def check(path, expected):
    return path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == expected


def prepare_gliner():
    base = "https://huggingface.co/onnx-community/gliner_small-v2.1/resolve/8142fb00740ccea973e64b1272949ff48653df5e/"
    for name, resource, expected in (
        ("gliner-tokenizer.json", "tokenizer.json", "677203884d026e721115cf0daccf70ec4239545a13d6619e3e66d7151e0c9ce3"),
        ("gliner.onnx", "onnx/model_int8.onnx", "c76c90920547fd937aaf505e7f2de5ec73168bf1c25abbb55a298104cb061400"),
    ):
        target = VENV / name
        if check(target, expected):
            continue
        print("Downloading GLiNER for local resume reading…", flush=True)
        with NamedTemporaryFile(dir=VENV, delete=False) as output:
            temp = Path(output.name)
        try:
            with urllib.request.urlopen(base + resource, timeout=90) as response, temp.open("wb") as output:
                shutil.copyfileobj(response, output)
            if not check(temp, expected):
                raise ValueError("GLiNER checksum mismatch")
            temp.replace(target)
        finally:
            temp.unlink(missing_ok=True)


def prepare_model():
    destination = ROOT / "models"
    if all(check(VENV / name, digest) for name, (_, digest) in ASSETS.items()):
        return
    destination.mkdir(exist_ok=True)
    for name, (resource, expected) in ASSETS.items():
        target = destination / name
        if check(target, expected):
            continue
        print("Downloading local search files from Hugging Face…", flush=True)
        url = (
            "https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/resolve/main/"
            + resource
        )
        with NamedTemporaryFile(dir=destination, delete=False) as output:
            temp = Path(output.name)
        try:
            with (
                urllib.request.urlopen(url, timeout=45) as response,
                temp.open("wb") as output,
            ):
                shutil.copyfileobj(response, output)
            if not check(temp, expected):
                raise ValueError("Model download failed its checksum.")
            temp.replace(target)
        finally:
            temp.unlink(missing_ok=True)


def install(requirements):
    signature = hashlib.sha256(Path(requirements).read_bytes()).hexdigest()
    marker = VENV / (requirements + ".installed")
    if marker.is_file() and marker.read_text() == signature:
        return
    check_pins = """from importlib.metadata import version
from pathlib import Path
import sys
for line in Path(sys.argv[1]).read_text().splitlines():
    package, pin = line.split("==")
    if version(package) != pin:
        sys.exit(1)
"""
    if subprocess.run(
        [PYTHON, "-c", check_pins, requirements], capture_output=True, check=False
    ).returncode:
        subprocess.run(
            [PYTHON, "-m", "pip", "install", "--only-binary=:all:", "-r", requirements],
            check=True,
        )
    marker.write_text(signature)


def main():
    os.chdir(ROOT)
    if sys.version_info < (3, 11):  # noqa: UP036
        sys.exit("Install Python 3.12 and start ApplyPilot again.")
    if not (ROOT / "dist/index.html").exists():
        npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
        if not npm:
            sys.exit(
                "Use the starter ZIP with a prebuilt interface, or install Node.js 24."
            )
        subprocess.run([npm, "ci", "--no-audit", "--no-fund"], check=True)
        subprocess.run([npm, "run", "build"], check=True)
    if not PYTHON.exists():
        print("Creating a private Python environment…", flush=True)
        venv.create(VENV, with_pip=True)
    install("requirements.txt")
    if "--basic" not in sys.argv:
        try:
            install("requirements-mail.txt")
        except (OSError, subprocess.CalledProcessError):
            print("Gmail setup unavailable. Restart online to retry, or paste updates in Jobs.")
    if "--basic" not in sys.argv:
        try:
            install("requirements-layout.txt")
        except (OSError, subprocess.CalledProcessError):
            print("Docling unavailable. PDF text reading is still available.")
        try:
            install("requirements-gemini.txt")
        except (OSError, subprocess.CalledProcessError):
            print("Gemini setup unavailable. Continuing with local features.")
    if "--basic" not in sys.argv:
        try:
            install("requirements-search.txt")
            prepare_model()
        except (OSError, ValueError, subprocess.CalledProcessError) as error:
            print(
                f"Starting with keyword search. Run setup again to retry local semantic search. {error}"
            )
        try:
            prepare_gliner()
        except (OSError, ValueError):
            print("GLiNER unavailable. Check the detected sections during review.")
    if "--setup-only" not in sys.argv:
        sys.exit(subprocess.call([PYTHON, "run.py", "--open"]))


if __name__ == "__main__":
    try:
        main()
    except (OSError, subprocess.CalledProcessError) as exc:
        sys.exit(
            f"Setup could not finish. Check internet access and use a writable folder. See README.md. {exc}"
        )
    except KeyboardInterrupt:
        pass
