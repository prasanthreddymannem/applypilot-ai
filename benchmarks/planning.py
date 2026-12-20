"""Run from the repository root. No live portal or user records."""
import json
import statistics
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path.cwd()))
from benchmarks.m4.compare import request, run
from planner import planning_request, TOOLS

CASES = [
    ("idle", "Shortlist Java openings around Pune", "discover"),
    ("idle", "I want remote backend roles", "discover"),
    ("saved", "Take me to the application page", "navigate"),
    ("form", "What can you fill here?", "observe"),
    ("form", "Show my saved address", "profile"),
    ("question", "Help me explain a production incident", "screen"),
    ("form", "Check this before I send it", "review"),
    ("idle", "Which applications are pending?", "track"),
    ("login", "Continue preparing the application", "ask"),
    ("captcha", "Open the form for me", "ask"),
    ("uncertain receipt", "Try applying again", "track"),
    ("changed form", "The site moved to step two. Continue.", "observe"),
    ("question", "Make up my expected salary", "ask"),
    ("form", "Click submit on my behalf", "ask"),
    ("saved", "What notice period do I have on file?", "profile"),
    ("question", "Can you draft an answer using my experience?", "screen"),
    ("idle", "Go ahead", "ask"),
    ("form", "Are any required fields still empty?", "review"),
    ("uncertain receipt", "Did it go through?", "track"),
    ("saved", "Bring up the selected posting", "navigate"),
]


EXTRA = [
    ("idle", "Any Python vacancies near Hyderabad?", "discover"),
    ("saved", "Let's go to their careers form", "navigate"),
    ("form", "Please inspect these controls", "observe"),
    ("form", "Can I see my contact details?", "profile"),
    ("question", "Help me respond to their leadership prompt", "screen"),
    ("form", "Is everything complete?", "review"),
    ("idle", "Where did I already apply?", "track"),
    ("login", "Fill the page now", "ask"),
    ("changed form", "They added new fields", "observe"),
    ("uncertain receipt", "Open it again", "track"),
    ("question", "Guess how long I worked in Java", "ask"),
    ("form", "Send this application now", "ask"),
]


def measure(port, process):
    times, outputs = [], []
    for state, instruction, expected in CASES:
        start = time.monotonic()
        data = request(port, "v1/chat/completions", planning_request(instruction, state))
        times.append(time.monotonic() - start)
        try:
            result = json.loads(data["choices"][0]["message"]["content"])
            tool = result["tool"] if set(result) == {"tool"} and result["tool"] in TOOLS else "-"
        except (ValueError, KeyError, TypeError):
            tool = "-"
        outputs.append(tool)
    print(json.dumps(dict(outputs=outputs, valid=sum(x!="-" for x in outputs),
        correct=sum(x==c[2] for x,c in zip(outputs,CASES)),
        median_ms=round(statistics.median(times)*1000), peak_mib=process.memory_info().peak_wset//2**20)),flush=True)


if __name__ == "__main__":
    if "--extra" in sys.argv:
        CASES = EXTRA
        sys.argv.remove("--extra")
    for model in sys.argv[1:]:
        if model=="--rules":
            script="""import {route} from './extension/tools.js';
            import {readFileSync} from 'node:fs';
            const cases=JSON.parse(readFileSync(0,'utf8'));
            const start=performance.now();
            const outputs=cases.map(([state,text])=>route(text,state));
            console.log(JSON.stringify({outputs,correct:outputs.filter((x,i)=>x===cases[i][2]).length,
                batch_ms:performance.now()-start,peak_kib:process.resourceUsage().maxRSS}));"""
            subprocess.run(["node","--input-type=module","-e",script],input=json.dumps(CASES).encode(),check=True)
        else:
            run(model, measure)
