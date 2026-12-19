import io
import json
import sys
import zipfile
from pathlib import PurePosixPath

from docx import Document
from docx.table import Table
from pypdf import PdfReader


def extract(raw, kind):
    stream = io.BytesIO(raw)
    if kind == "pdf":
        if not raw.startswith(b"%PDF-"):
            raise ValueError
        reader = PdfReader(stream)
        if reader.is_encrypted:
            raise ValueError
        if len(reader.pages) > 20:
            raise ValueError
        for number, page in enumerate(reader.pages, 1):
            yield page.extract_text(), f"Page {number}"
    elif kind == "docx":
        with zipfile.ZipFile(stream) as archive:
            files = archive.infolist()
            if len(files) > 1000 or sum(f.file_size for f in files) > 50 * 1024**2:
                raise ValueError
            for part in files:
                path = PurePosixPath(part.filename)
                if path.is_absolute() or ".." in path.parts or part.filename.endswith("vbaProject.bin"):
                    raise ValueError
        stream.seek(0)
        document = Document(stream)
        if document.sections:
            first = document.sections[0]
            header = first.first_page_header if first.different_first_page_header_footer else first.header
            for index, paragraph in enumerate(header.paragraphs, 1):
                yield paragraph.text, f"Header paragraph {index}"
        for index, element in enumerate(document.iter_inner_content(), 1):
            if isinstance(element, Table):
                for number, row in enumerate(element.rows, 1):
                    for col, cell in enumerate(row.cells, 1):
                        yield cell.text, f"Table {index}, row {number}, cell {col}"
            else:
                yield element.text, f"Paragraph {index}"


def main():
    raw = sys.stdin.buffer.read(10 * 1024**2 + 1)
    if len(raw) > 10 * 1024**2:
        raise ValueError
    lines = []
    length = 0
    for text, where in extract(raw, sys.argv[1]):
        length += len(text)
        if length > 150000:
            raise ValueError
        for line in text.splitlines():
            if line.strip():
                lines.append({"text": line.strip(), "where": where})
                if len(lines) > 3000:
                    raise ValueError
    print(json.dumps(lines))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        sys.exit(2)
