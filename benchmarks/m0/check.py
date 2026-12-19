"""Offline smoke checks with fictional application evidence only."""
import sqlite3
from io import BytesIO
from pathlib import Path
from time import perf_counter

from docx import Document
from pypdf import PdfReader
from reportlab.pdfgen.canvas import Canvas

stories = [
    "I restored checkout after a failed release by rolling back the deployment.",
    "I cut database query latency by 35% using PostgreSQL indexes.",
    "I mentored two junior engineers through weekly code reviews.",
    "I migrated a billing worker to Docker on AWS.",
]
questions = [
    "How did you recover from a production outage?",
    "Describe speeding up SQL reads.",
    "How have you coached less experienced developers?",
    "Tell us about containerizing a cloud service.",
]


def documents():
    lines = ["Asha Rao | asha@example.org", "Backend Engineer | 2021 - 2024", *stories]
    pdf = BytesIO()
    canvas = Canvas(pdf)
    doc = Document()
    for index, line in enumerate(lines):
        canvas.drawString(40, 780 - index * 20, line)
        doc.add_paragraph(line)
    canvas.save()
    doc.add_table(rows=1, cols=1).cell(0, 0).text = "C++ and C#"
    word = BytesIO()
    doc.save(word)
    extracted = Document(word)
    assert extracted.tables[0].cell(0, 0).text == "C++ and C#"
    assert [p.text for p in extracted.paragraphs] == lines
    assert PdfReader(pdf).pages[0].extract_text().splitlines() == lines
    print("PDF and DOCX exact lines:", len(lines), "DOCX table OK")


def lexical():
    db = sqlite3.connect(":memory:")
    db.execute("CREATE VIRTUAL TABLE bank USING fts5(story)")
    db.executemany("INSERT INTO bank VALUES (?)", [(s,) for s in stories])
    for term in ["PostgreSQL", "outage"]:
        rows = db.execute("SELECT rowid FROM bank WHERE bank MATCH ? ORDER BY rank", (term,)).fetchall()
        print(sqlite3.sqlite_version, term, rows)
        assert rows == ([(2,)] if term == "PostgreSQL" else [])
    db.close()


def semantic():
    import numpy as np
    import onnxruntime as ort
    import psutil
    from tokenizers import Tokenizer

    root = Path(".venv")
    start = perf_counter()
    tokenizer = Tokenizer.from_file(str(root / "tokenizer.json"))
    tokenizer.enable_padding()
    tokenizer.enable_truncation(max_length=256)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    session = ort.InferenceSession(str(root / "mini.onnx"), options, providers=["CPUExecutionProvider"])
    batch = tokenizer.encode_batch(stories + questions)
    inputs = {"input_ids": "ids", "attention_mask": "attention_mask", "token_type_ids": "type_ids"}
    feed = {name: np.array([getattr(item, attr) for item in batch], dtype=np.int64)
            for name, attr in inputs.items()}
    hidden = session.run(None, feed)[0]
    mask = feed["attention_mask"][:, :, None]
    vectors = (hidden * mask).sum(axis=1) / mask.sum(axis=1)
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
    scores = vectors[len(stories):] @ vectors[:len(stories)].T
    print(scores.round(3), "seconds", round(perf_counter() - start, 3))
    print("peak working set MiB", psutil.Process().memory_info().peak_wset // 2**20)
    assert scores.argmax(axis=1).tolist() == list(range(len(questions)))


if __name__ == "__main__":
    documents()
    lexical()
    semantic()
