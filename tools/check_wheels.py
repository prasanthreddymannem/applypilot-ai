"""Require hashed, non-yanked PyPI wheels in the CI install report."""
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit


def verify(report):
    if not report["install"]:
        raise ValueError("No wheels recorded")
    for item in report["install"]:
        source = item["download_info"]
        url = urlsplit(source["url"])
        digest = source.get("archive_info", {}).get("hashes", {}).get("sha256", "")
        if (url.scheme != "https" or url.netloc != "files.pythonhosted.org"
                or not url.path.endswith(".whl") or item["is_yanked"]
                or item["is_direct"] or not re.fullmatch("[0-9a-f]{64}", digest)):
            raise ValueError("Unexpected wheel provenance for " + item["metadata"]["name"])
    print(f"Verified provenance metadata for {len(report['install'])} wheels")


if __name__ == "__main__":
    verify(json.loads(Path(sys.argv[1]).read_bytes()))
