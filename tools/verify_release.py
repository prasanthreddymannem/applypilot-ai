"""Verify the public v0.1.0 release from an unauthenticated connection."""
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

REPO = "prasanthreddymannem/applypilot-ai"
TAG = "v0.1.0"
BASE = f"https://github.com/{REPO}/releases"
OUT = Path(__file__).resolve().parents[1] / "build" / TAG


def download(url):
    with urlopen(url, timeout=180) as response:
        if response.status != 200:
            raise ValueError(url)
        return response.read()


def main():
    release = json.loads(download(f"https://api.github.com/repos/{REPO}/releases/tags/{TAG}"))
    page = f"{BASE}/tag/{TAG}"
    if release["draft"] or not release["prerelease"] or release["html_url"] != page:
        raise ValueError("Unexpected release status")
    download(page)
    expected = {f"ApplyPilot-{target}.zip" for target in ("Windows-x64", "Windows-ARM64", "Starter")}
    expected.add("SHA256SUMS.txt")
    if {item["name"] for item in release["assets"]} != expected:
        raise ValueError("Unexpected release assets")
    hashes = {}
    for name in sorted(expected):
        url = f"{BASE}/download/{TAG}/{name}"
        if url not in release["body"]:
            raise ValueError(f"Missing release link for {name}")
        remote = download(url)
        if remote != (OUT / name).read_bytes():
            raise ValueError(f"Remote bytes differ for {name}")
        if name.endswith(".zip"):
            hashes[name] = hashlib.sha256(remote).hexdigest()
        else:
            manifest = remote.decode("ascii")
        print("Verified", name, len(remote), flush=True)
    lines = sorted(f"{digest}  {name}" for name, digest in hashes.items())
    if lines != sorted(manifest.splitlines()):
        raise ValueError("Checksum mismatch")
    print("Verified public prerelease and checksums", page)


if __name__ == "__main__":
    main()
