import io
import json
import sys
import zipfile
from collections import Counter
from pathlib import PurePosixPath

from docx import Document
from docx.table import Table
from pypdf import PdfReader


def extract(raw, kind, warnings=None):
    warnings = [] if warnings is None else warnings
    stream = io.BytesIO(raw)
    if kind == "pdf":
        if not raw.startswith(b"%PDF-"):
            raise ValueError
        reader = PdfReader(stream)
        if reader.is_encrypted:
            raise ValueError
        if len(reader.pages) > 20:
            raise ValueError
        layout = None
        try:
            from docling_parse.pdf_parser import DoclingPdfParser
            layout = DoclingPdfParser().load(io.BytesIO(raw))
        except Exception:
            warnings.append("Docling unavailable. Check PDF reading order.")
        for number, page in enumerate(reader.pages, 1):
            text = page.extract_text()
            source = f"Page {number}"
            if layout:
                try:
                    cells = layout.get_page(number).textline_cells
                    # Read distinct columns downwards when a consistent gutter
                    # separates both groups. Keep aligned dates with their row.
                    boxes = [(c, c.rect.to_bounding_box()) for c in cells]
                    split = None
                    for x in sorted({b.l for _, b in boxes}):
                        left = [b for _, b in boxes if b.l < x]
                        right = [b for _, b in boxes if b.l >= x]
                        if min(len(left), len(right)) >= 3 and max(b.r for b in left) + 12 < x and sum(
                            any(ch.isalpha() for ch in c.text) for c,b in boxes if b.l>=x) >= 3:
                            split = x
                            break
                    ordered = [c for c,b in sorted(boxes, key=lambda pair: (
                        split is not None and pair[1].l >= split, -round(pair[1].t/3), pair[1].l))]
                    candidate = "\n".join(c.text for c in ordered)
                    if candidate.strip() and (not text.strip() or Counter(candidate.split()) == Counter(text.split())):
                        text = candidate
                        source += " · Docling"
                    elif candidate.strip():
                        warnings.append(f"Page {number}: PDF readers disagree. Compare with the original.")
                        # Keep lines found by only one reader available for manual review.
                        missing = [c.text for c in ordered if c.text.strip() and
                                   " ".join(c.text.split()) not in " ".join(text.split())]
                        if missing:
                            yield "\n".join(missing), f"Other text · Page {number}"
                except Exception:
                    warnings.append(f"Page {number}: layout unavailable. Check the extracted text.")
            if not text.strip():
                warnings.append(f"Page {number} has no readable text. Paste a transcription.")
            yield text, source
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
        seen = set()
        for section in document.sections:
            for area in (section.first_page_header, section.header, section.even_page_header,
                         section.footer, section.first_page_footer, section.even_page_footer):
                if area.is_linked_to_previous:
                    continue
                for index, element in enumerate(area.iter_inner_content(), 1):
                    text = ("\n".join(c.text for row in element.rows for c in row.cells)
                            if isinstance(element, Table) else element.text)
                    if text.strip() and text not in seen:
                        seen.add(text)
                        yield text, f"Header or footer {index}"
        for index, element in enumerate(document.iter_inner_content(), 1):
            if isinstance(element, Table):
                for number, row in enumerate(element.rows, 1):
                    for col, cell in enumerate(row.cells, 1):
                        yield cell.text, f"Table {index}, row {number}, cell {col}"
            else:
                yield element.text, f"Paragraph {index}"
        for index, node in enumerate(document.element.xpath("//w:txbxContent | //w:sdtContent"), 1):
            from docx.oxml.ns import qn
            extra = "\n".join("".join(t.text or "" for t in p.iter(qn("w:t")))
                              for p in node.iter(qn("w:p")))
            if extra.strip():
                yield extra, f"Other text · Word box {index}"


def main():
    raw = sys.stdin.buffer.read(10 * 1024**2 + 1)
    if len(raw) > 10 * 1024**2:
        raise ValueError
    lines = []
    length = 0
    warnings = []
    for text, where in extract(raw, sys.argv[1], warnings):
        length += len(text)
        if length > 150000:
            raise ValueError
        for line in text.splitlines():
            if line.strip():
                lines.append({"text": line.strip(), "where": where})
                if len(lines) > 3000:
                    raise ValueError
    if lines:
        lines[0]["warnings"] = warnings
    print(json.dumps(lines))


if __name__ == "__main__":
    try:
        if sys.platform.startswith("linux"):
            import resource
            resource.setrlimit(resource.RLIMIT_AS, (2 * 1024**3, 2 * 1024**3))
        main()
    except Exception:
        sys.exit(2)
