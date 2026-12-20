"""Offline heading and entity hints. Never replace or discard the source."""
from functools import lru_cache
from pathlib import Path
import re
from threading import Lock

from matching import similarities

HEADINGS = {
    "Experience": ["Employment history", "Professional experience", "Career journey", "Where I worked", "Work history"],
    "Education": ["Education", "Academic background", "University studies", "Academic qualifications", "Schooling"],
    "Skill": ["Technical skills", "Tools and technologies"],
    "Project": ["Personal projects", "Selected projects"],
    "Other": ["Professional summary", "Personal details", "Certifications", "Achievements", "Interests"]
}
LABELS = ["company", "job title", "university", "degree"]
LOCK = Lock()


@lru_cache(maxsize=1)
def recognizer():
    from tokenizers import Tokenizer
    import onnxruntime as ort
    root = Path(__file__).parent / ".venv"
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    opts.enable_cpu_mem_arena = False
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_BASIC
    return Tokenizer.from_file(str(root/"gliner-tokenizer.json")), ort.InferenceSession(
        str(root/"gliner.onnx"), opts, providers=["CPUExecutionProvider"])


def entities(words):
    import numpy as np
    tokenizer, model = recognizer()
    prefix = [w for label in LABELS for w in ("<<ENT>>", label)] + ["<<SEP>>"]
    tokens = tokenizer.encode(prefix + words, is_pretokenized=True)
    if len(tokens.ids) > 480:
        raise ValueError("Too many subwords")
    mask = [w-len(prefix)+1 if w is not None and w >= len(prefix)
            and w != tokens.word_ids[i-1] else 0 for i, w in enumerate(tokens.word_ids)]
    spans = np.asarray([(i,i+j) for i in range(len(words)) for j in range(12)], dtype=np.int64)
    valid = spans[:,1] < len(words)
    spans[~valid] = 0
    scores, = model.run(["logits"],{
        "input_ids": np.array([tokens.ids], dtype=np.int64),
        "attention_mask": np.array([tokens.attention_mask], dtype=np.int64),
        "words_mask": np.array([mask], dtype=np.int64),
        "text_lengths": np.array([[len(words)]], dtype=np.int64),
        "span_idx": spans[None], "span_mask": valid[None]})
    for i, width, label in zip(*np.where(scores[0] > 0.62)):
        if i+width < len(words):
            yield int(i), int(i+width), LABELS[label]


def annotate(lines):
    result = {"headings": {}, "entities": {}, "warnings": []}
    candidates = [i for i,line in enumerate(lines)
                  if re.fullmatch(r"[\w &/.'’\-]{3,48}:?",line.strip())
                  and not re.search(r"\d",line) and len(line.split())<=5]
    if len(candidates)>100:
        result["warnings"].append("Only the first 100 possible headings were compared by meaning.")
    candidates = candidates[:100]
    with LOCK:
        if candidates:
            try:
                labels = [key for key, values in HEADINGS.items() for _ in values]
                examples = [s for values in HEADINGS.values() for s in values]
                sims = similarities([lines[i] for i in candidates]+examples,len(candidates))
                for i,row in zip(candidates,sims):
                    best = labels[row.argmax()]
                    if best != "Other" and row.max() >= .65 and row.max()-max(
                            v for k,v in zip(labels,row) if k!=best) >= .09:
                        result["headings"][i] = best
            except Exception:
                result["warnings"].append("Semantic headings unavailable. Check section names.")
        try:
            indexed = [(i,m.group()) for i,line in enumerate(lines)
                       for m in re.finditer(r"\w+(?:[-_]\w+)*|\S", line)]
            if len(indexed)>2400:
                result["warnings"].append("Only the first 2,400 tokens were checked for names of roles and schools.")
            for offset in range(0,min(len(indexed),2400),120):
                part = indexed[offset:offset+120]
                for start,end,label in entities([w for _,w in part]):
                    i = part[start][0]
                    if part[end][0]==i:
                        result["entities"].setdefault(i,{})[label] = " ".join(w for _,w in part[start:end+1])
        except Exception:
            result["warnings"].append("GLiNER could not finish. Check the work and education sections.")
    return result
