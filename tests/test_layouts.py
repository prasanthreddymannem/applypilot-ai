"""Exercise actual file decoding and the same grouping function as import review."""
import io
import json
import subprocess

import pytest
from docx import Document
from reportlab.pdfgen.canvas import Canvas
from parser.parse import extract


@pytest.mark.parametrize("kind", ["pdf", "docx"])
@pytest.mark.parametrize("inline", [False, True])
def test_repeated_employer_and_degree(kind, inline):
    dates = "Jan 2021 - Present"
    title = "Assistant System Engineer"
    employer = "Tata Consultancy Services"
    header = [employer, title + " | " + dates] if inline else [employer, title, dates]
    lines = ["Professional Experience", *header, "Built APIs", "Professional Experience",
             f"{title} | {employer} | {dates}", "Maintained reports",
             "Education", "Example University | B.Tech | 2016 - 2020",
             "B.Tech | Example University | 2016 - 2020"]
    stream = io.BytesIO()
    if kind == "pdf":
        pdf = Canvas(stream)
        for index, line in enumerate(lines):
            if index == len(header) + 2:
                pdf.showPage()
            pdf.drawString(45, 740 - index * 25, line)
        pdf.save()
    else:
        doc = Document()
        table = doc.add_table(rows=len(lines), cols=1)
        for index, line in enumerate(lines):
            table.cell(index, 0).text = line
        doc.save(stream)
    parsed = [dict(text=s.strip(), where=where) for text, where in extract(stream.getvalue(), kind)
              for s in text.splitlines() if s.strip()]
    script = """import {extract} from './web/extract.ts';
    import {readFileSync} from 'node:fs';
    console.log(JSON.stringify(extract(JSON.parse(readFileSync(0,'utf8')), 'fixture')))"""
    records = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", script], input=json.dumps(parsed).encode()))
    assert [(r["title"], r["context"], r["start"], r["end"]) for r in records] == [
        (title, employer, "2021-01", "Present"), ("B.Tech", "Example University", "2016", "2020")]
    assert all(s in records[0]["details"] for s in ("Built APIs", "Maintained reports"))
    assert employer in records[0]["excerpt"]
