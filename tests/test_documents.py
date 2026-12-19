import io
import subprocess
import sys
from pathlib import Path

from pypdf import PdfWriter


def parse_pdf(pages=1, encrypted=False):
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(width=600, height=800)
    if encrypted:
        writer.encrypt("synthetic")
    data = io.BytesIO()
    writer.write(data)
    return subprocess.run([sys.executable, str(Path("parser/parse.py")), "pdf"],
                          input=data.getvalue(), capture_output=True)


def test_unreadable_pdf():
    assert parse_pdf(encrypted=True).returncode == 2
    assert parse_pdf(pages=21).returncode == 2
    assert parse_pdf().stdout.strip() == b"[]"
