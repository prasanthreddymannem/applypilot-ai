"""Frozen QA evaluation. Run from the repository root with Python and Node 24."""

import hashlib
import io
import json
import subprocess
import sys
from pathlib import Path

from docx import Document
from reportlab.pdfgen.canvas import Canvas
from dataset import PEOPLE, STORIES, NEGATIVES, profile

sys.path.insert(0, str(Path.cwd()))
from parser.parse import extract
import screening


def render(kind, i, lines):
    stream = io.BytesIO()
    if kind == "pdf":
        page = Canvas(stream)
        for j, text in enumerate(lines):
            if j == 10 and i % 3 == 0:
                page.showPage()
            page.setFont("Helvetica", 8)
            if i % 3 == 1 and j >= 10:
                page.drawString(300, 760 - (j - 10) * 18, text)
            else:
                page.drawString(24, 760 - j * 18, text)
        page.save()
    else:
        doc = Document()
        if i % 3 == 0:
            doc.sections[0].header.paragraphs[0].text = lines[0]
            lines = lines[1:]
        if i % 3 == 1:
            table = doc.add_table(rows=0, cols=2)
            for n in range(0, len(lines), 2):
                for cell, text in zip(table.add_row().cells, lines[n : n + 2]):
                    cell.text = text
        else:
            for text in lines:
                doc.add_paragraph(text)
        doc.save(stream)
    return stream.getvalue()


def documents():
    for kind in ("pdf", "docx"):
        batch = []
        for i in range(len(PEOPLE)):
            lines, expected = profile(i)
            raw = render(kind, i, lines)
            extracted = [
                {"text": v.strip(), "where": loc}
                for text, loc in extract(raw, kind)
                for v in text.splitlines()
                if v.strip()
            ]
            batch.append(dict(lines=extracted, expected=expected))
        print(kind, flush=True)
        subprocess.run(
            ["node", "tests/score.mjs"], input=json.dumps(batch).encode(), check=True
        )


def retrieval():
    bank = {
        t: dict(
            id=t,
            version=2,
            title=t,
            details=d,
            kind="Story",
            outcome="",
            context="",
            end="",
        )
        for t, d, _ in STORIES
    }
    job = {"role": "Technical Specialist", "requirements": []}

    def search(question):
        return screening.review(question, job, {}, bank)

    first = hits = 0
    misses = []
    for title, _, questions in STORIES:
        for question in questions:
            result = search(question)
            ranked = [r["id"] for r in result["evidence"][:3]]
            hits += title in ranked
            first += ranked[:1] == [title]
            if title not in ranked:
                misses.append((title, question, ranked))
    negatives = [search(q) for q in NEGATIVES]
    print(
        "semantic", result["semantic"], "first", first, "top3", hits, "misses", misses
    )
    print(
        "negative suggestions",
        sum(bool(r["evidence"]) for r in negatives),
        "starters",
        sum(bool(r["starter"]) for r in negatives),
        "clarifications",
        sum(bool(r["clarification"]) for r in negatives),
    )
    for q, r in zip(NEGATIVES, negatives):
        if r["evidence"]:
            print(q, [(s["title"], s["reason"]) for s in r["evidence"]])


if __name__ == "__main__":
    data = Path(__file__).with_name("dataset.py").read_bytes().replace(b"\r\n", b"\n")
    print(hashlib.sha256(data).hexdigest())
    documents()
    retrieval()

    def offline(*args):
        raise ImportError("Deliberately disable MiniLM")

    screening.similarities = offline
    retrieval()
