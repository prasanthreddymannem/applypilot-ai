"""Generate fictional text PDFs and Word files. Run from project root."""
import io
import json
from pathlib import Path
import subprocess
import sys
from docx import Document
from reportlab.pdfgen.canvas import Canvas

sys.path.insert(0, str(Path.cwd()))
from parser.parse import extract


def fixture(i, kind):
    name = ["Asha Rao", "Maya Stone", "Rui Chen", "Hannah Fox", "Jean Martin"][i % 5]
    role = ["Backend Engineer", "Data Scientist", "QA Analyst", "Developer", "DevOps Engineer"][i % 5]
    employer = f"Northwind {i}"
    email = f"applicant{i}@example.org"
    phone = f"+1 202 555 01{i:02}"
    skills = ["Python", "C++", "SQL"] if i % 2 else ["Java", "React", "C#"]
    sep = [" | ", " at ", ", ", " - "][i % 4]
    job = role + sep + employer
    dates = "Jan 2021 - Present"
    school = "River College"
    degree = "BSc Computing"
    project = f"Delivery monitor {i}"
    award = "Received the reliability award"
    expected = {
        "Contact": [name, email, phone], "Skill": skills,
        "Education": [degree+"|"+school], "Project": [project],
        "Experience": [role+"|"+employer+"|2021-01|Present"], "Achievement": [award],
    }
    lines = [name, email+" | "+phone, "Technical Skills" if i%2 else "SKILLS:",
             ["; ", ", ", " | "][i%3].join(skills + skills[:1]),
             "Employment History" if i%2 else "Work Experience"]
    if i in (3, 7):
        lines.extend([role, employer, dates])
    else:
        lines.extend([job, dates] if i%2 else [job+" | "+dates])
    lines.extend(["- Fixed checkout retries", "Education", degree+" | "+school,
                  "Selected Projects", project, "- Built a latency dashboard",
                  "Awards" if i%2 else "Achievements", award])
    if i == 8:
        lines[2] = "Toolbox"
    if i == 9:
        lines[1] = email
        expected["Contact"].remove(phone)
        lines[0] = "R. K. Rao, PhD"
        expected["Contact"][0] = lines[0]
    stream = io.BytesIO()
    if kind == "pdf":
        pdf = Canvas(stream)
        for n, text in enumerate(lines):
            x, y = 36, 780 - n*26
            if i%3 == 1 and n >= 8:
                x, y = 306, 780 - (n-8)*26
            if i%3 == 2 and n == 8:
                pdf.showPage()
            pdf.setFont("Helvetica", 9)
            pdf.drawString(x, y, text)
        pdf.save()
    else:
        doc = Document()
        table = doc.add_table(rows=len(lines)//2+1, cols=2) if i%2 else None
        for n, text in enumerate(lines):
            if table is not None:
                table.cell(n//2,n%2).text = text
            else:
                doc.add_paragraph(text)
        doc.save(stream)
    return stream.getvalue(), expected


if __name__ == "__main__":
    from resume_nlp import annotate
    tests = []
    for kind in ("pdf", "docx"):
        for i in range(10):
            raw, expected = fixture(i, kind)
            lines = [{"text": line.strip(), "where": where} for text, where in extract(raw, kind)
                     for line in text.splitlines() if line.strip()]
            hints = annotate([line["text"] for line in lines])
            for index, line in enumerate(lines):
                line["heading"] = hints["headings"].get(index)
                line["entities"] = hints["entities"].get(index)
            if hints["warnings"]:
                print(hints["warnings"], file=sys.stderr)
            tests.append({"lines": lines, "expected": expected})
    subprocess.run(["node", "tests/score.mjs"], input=json.dumps(tests).encode(), check=True)
