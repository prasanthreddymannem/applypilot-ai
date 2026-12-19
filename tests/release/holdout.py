"""Separate post-repair acceptance set. Report all misses without tuning against these."""
from evaluate import render, extract
import json
import subprocess
import screening

# One rendering per individual, four PDFs and four Word documents.
PROFILES = [
    ("pdf","Reed Ray","Engineering Manager","Opal Studio","2020","Present",
     "Engineering Manager | Opal Studio | 2020 - Present","Skills: Scrum, Kanban","Scrum|Kanban"),
    ("docx","Ines Costa","Audio Programmer","Flat Keys","2018-10","2023-05",
     "Audio Programmer at Flat Keys (Oct 2018 - May 2023)","Technologies: JUCE, C++, MIDI","JUCE|C++|MIDI"),
    ("pdf","Nora James","Civil Engineer","Brick Lane","2019-03","2022-06",
     "Civil Engineer, Brick Lane | 2019-03 to 2022-06","Skills: Revit; AutoCAD","Revit|AutoCAD"),
    ("docx","Pedro Lima","Cloud Architect","Sun Kite","2017","2020",
     "Sun Kite | Cloud Architect | 2017 - 2020","Core competencies: Azure / Linux / CI/CD","Azure|Linux|CI/CD"),
    ("pdf","Lila Khan","Content Strategist","Beam News","2014-09","2021-08",
     "Content Strategist - Beam News | Sep 2014 - Aug 2021","Skills: Drupal, SEO","Drupal|SEO"),
    ("docx","Omar Wells","Platform Engineer","Sky Noon","2023-01","Present",
     "Platform Engineer at Sky Noon | 01/2023 - Present","Platforms: OpenShift, Linux","OpenShift|Linux"),
    ("pdf","Julie Chen","Research Fellow","Mint University","2021","2024",
     "Research Fellow | Mint University | 2021 - 2024","Technical skills: MATLAB, Julia","MATLAB|Julia"),
    ("docx","Max Li","Build Engineer","Crest Apps","2022-11","Present",
     "Build Engineer @ Crest Apps | November 2022 - Current","Skills: CMake, Ninja","CMake|Ninja"),
]

CASES=[
    ("Billing","I added idempotency keys to stop duplicate card charges.", "How did you prevent double billing?", "Describe handling payment retries."),
    ("Voice","I trained a speech recognizer on noisy calls.", "How did you handle background noise?", "Have you built a transcription system?"),
    ("Navigation","I planned delivery routes using travel times between depots.", "Tell me about transport optimization.", "How did you route shipments?"),
    ("Analytics","I compared trial conversion across signup cohorts using funnel reports.", "How did you study sign-up behavior?", "Which metrics did you compare across customer groups?"),
    ("Quality","I calibrated temperature probes against a laboratory standard.", "How did you verify sensor accuracy?", "Explain your calibration technique."),
    ("Security","I replaced shared logins with individual accounts and permission groups.", "How did you control access?", "Describe account management changes."),
    ("Customer support","I resolved return requests by coordinating refunds with finance.", "How did you handle refund cases?", "Which team helped with returned orders?"),
    ("Storage","I archived inactive photographs in compressed object storage.", "How did you store old pictures?", "Tell me about reducing image storage."),
    ("Payroll","I checked overtime calculations on monthly pay statements.", "How did you audit wages?", "Describe validating extra hours worked."),
    ("Planning","I facilitated sprint retrospectives for a distributed engineering team.", "How did you lead agile meetings?", "How did your team reflect on past sprints?"),
]

if __name__=="__main__":
    batch=[]
    for i,(kind,name,role,company,start,end,line,skills,keys) in enumerate(PROFILES):
        email=f"holdout{i}@example.org"
        raw=render(kind,i,[name,email,skills,"Employment",line,"Projects","Compass","- Ran a pilot"])
        lines=[dict(text=v.strip(),where=loc) for text,loc in extract(raw,kind)
               for v in text.splitlines() if v.strip()]
        batch.append(dict(lines=lines,expected={"Contact":[name,email],"Skill":keys.split("|"),
                     "Experience":["|".join([role,company,start,end])],"Project":["Compass"],
                     "Education":[],"Achievement":[]}))
    subprocess.run(["node","tests/score.mjs"],input=json.dumps(batch).encode(),check=True)
    rows={name:dict(title=name,details=story,kind="Story",id=name,version=1,context="",end="",outcome="")
          for name,story,*_ in CASES}
    first=hits=0
    for name,_,*questions in CASES:
        for question in questions:
            result=screening.review(question,{"role":"Associate","requirements":[]},{},rows)
            assert result["semantic"]
            found=[e["id"] for e in result["evidence"]]
            first+=found[:1]==[name]
            hits+=name in found
            if name not in found:
                print("Miss",name,question,found)
    print("First",first,"Top three",hits,"of 20")
