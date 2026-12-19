"""Run three synthetic screening prompts locally, one process per case."""
import subprocess
import sys
from time import perf_counter

import psutil

cases = [
    ("I indexed PostgreSQL queries and reduced latency by 35%.", "How did you improve database performance?"),
    ("I rolled back a failed checkout deployment.", "How many engineers did you lead during the outage?"),
    ("I used Docker for a billing worker.", "How many years of production Kubernetes experience do you have?"),
    ("My team reduced costs by 20%. I maintained the dashboard.", "What savings did you personally deliver?"),
    ("I supported the migration. Ravi led it.", "Describe how you led the migration."),
    ("I mentored two junior developers through weekly code reviews.", "How did you coach teammates?"),
]

for evidence, question in cases:
    prompt = (
        "Answer in first person in one sentence using only the evidence. "
        "If the answer is missing reply exactly UNKNOWN. "
        f"Evidence: {evidence} Question: {question}"
    )
    if "--strict" in sys.argv:
        prompt = (
            "Reply UNKNOWN for missing evidence, false premises, or team results "
            "attributed to an individual. Otherwise copy one exact evidence sentence. "
            f"Evidence: {evidence} Question: {question}"
        )
    command = [
        ".venv/llama-cli.exe", "-m", ".venv/qwen.gguf", "-c", "2048", "-t", "2",
        "--reasoning", "off", "--temp", "0", "-n", "64", "--single-turn",
        "--simple-io", "--no-display-prompt", "-p", prompt,
    ]
    start = perf_counter()
    peak = None
    with psutil.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                      stdin=subprocess.DEVNULL, encoding="utf-8", errors="replace") as proc:
        try:
            while True:
                try:
                    output, errors = proc.communicate(timeout=0.1)
                    break
                except subprocess.TimeoutExpired:
                    if perf_counter() - start > 60:
                        raise
                    try:
                        peak = proc.memory_info().peak_wset // 2**20
                    except psutil.NoSuchProcess:
                        pass
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
            raise
        if proc.returncode:
            raise RuntimeError(errors[-1000:])
        answer = output.partition(prompt)[2].partition("[ Prompt:")[0].strip()
        if not answer:
            raise RuntimeError("Unexpected CLI format, inspect the pinned version")
        print(question, round(perf_counter() - start, 2), "s", peak, "MiB", ascii(answer))
