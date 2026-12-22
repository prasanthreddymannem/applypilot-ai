"""Conservative English posting analysis. Semantic retrieval only nominates evidence."""
import re
from datetime import date
from functools import lru_cache
from pathlib import Path

TECH = ("Python JavaScript TypeScript Java C++ C# C Go Rust SQL PostgreSQL MySQL Redis "
        "Docker Kubernetes AWS Azure GCP Kafka React Angular Vue Node.js FastAPI Django "
        "Terraform Linux Git CI/CD GraphQL MongoDB Scala Kotlin Spark Excel Tableau").split()
ALIASES = {"k8s": "kubernetes", "postgres": "postgresql", "js": "javascript", "nodejs": "node.js"}
RELATED = [{"docker", "kubernetes"}, {"javascript", "typescript"}, {"postgresql", "mysql", "sql"},
           {"aws", "azure", "gcp"}, {"fastapi", "django"}]
NEGATIVE = re.compile(r"\b(no|never|not|without|lack|lacking|haven't|cannot|can't|don't|unable|expired)\b", re.I)
TOKEN = re.compile(r"(?<![\w+#])(" + "|".join(map(re.escape, TECH + list(ALIASES))) + r")(?![\w+#])", re.I)


def canonical(text):
    word = text.casefold().strip(" .")
    return ALIASES.get(word, word)


def concepts(text):
    return {canonical(t) for t in TOKEN.findall(text)}


def preferences(posting, records):
    """Return comparison reasons only. Never give the browser raw personal terms."""
    text = posting.lower().replace("on-site", "onsite")
    notes, hits, conflicts = [], 0, 0

    def unique(key):
        values = {r["title"].lower().strip() for r in records if r["kind"] == "Contact"
                  and r["context"].lower() == key and not r["private"] and r["status"] == "Verified"}
        return next(iter(values)) if len(values) == 1 else ""

    deadline = re.search(r"(?:join(?:ing)?|notice period|start)(?:\s+within|\s+of|\s*:|\s+up to)?\s*(\d{1,3})\s*days?\b", text)
    immediate = re.search(r"\bimmediate joiners? only\b", text)
    if deadline or immediate:
        notice = unique("notice period")
        days = re.fullmatch(r"(\d{1,3})\s*days?", notice)
        duration = int(days[1]) if days else 0 if notice == "immediate" else None
        if duration is None:
            notes.append("Confirm availability for the posted joining deadline")
        elif duration > (0 if immediate else int(deadline[1])):
            conflicts += 1
            notes.append("Notice period may exceed the joining deadline")
        else:
            hits += 1
            notes.append("Notice period fits the stated deadline")
    mode = unique("work mode").replace("on-site", "onsite")
    if mode in ("remote", "onsite", "hybrid"):
        modes = set(re.findall(r"\b(?:remote|onsite|hybrid)\b", text))
        if mode == "remote" and re.search(r"\b(?:no|not) remote\b", text):
            notes.append("Remote preference conflicts with the posting")
            conflicts += 1
        elif modes == {mode}:
            hits += 1
            notes.append("Preferred work mode mentioned")
        elif modes and mode not in modes:
            conflicts += 1
            notes.append("Check work mode against your preference")
    return dict(preferences=notes, preferenceHits=hits, conflicts=conflicts)


def preparation_fit(role, requirements, records):
    """Rank evidence gaps, never infer eligibility or years using a specific skill."""
    verified = [r for r in records if r["status"] == "Verified" and not r["private"]]
    months = set()
    today = date.today()
    now = today.year * 12 + today.month - 1

    def index(value, upper=False):
        return int(value[:4])*12 + (int(value[5:])-1 if len(value)==7 else 11 if upper else 0)

    for r in verified:
        if r["kind"] == "Experience" and r["start"] and r["end"]:
            # Count each calendar month once. Round incomplete dates outwards so
            # we only flag a shortage if even the upper bound is insufficient.
            end = now if r["end"] == "Present" else min(now,index(r["end"],True))
            months.update(range(index(r["start"]),end+1))
    skills = {canonical(r["title"]) for r in verified if r["kind"]=="Skill"}
    degrees = [r["title"] for r in verified if r["kind"]=="Education"]
    matches = evaluate(requirements, records)["matches"]
    statuses = [m["status"] for m in matches]
    gaps = set()
    checks = set()
    if re.search(r"\b(senior|sr|staff|principal|lead|director|manager)\b",role,re.I):
        if not any(r["kind"]=="Experience" and
                   re.search(r"\b(senior|sr|staff|principal|lead|director|manager)\b",r["title"],re.I)
                   for r in verified):
            checks.add("Seniority needs review")
    for req, match in zip(requirements, matches):
        if req["priority"]=="Preferred":
            continue
        text = req["text"].lower()
        required = req["priority"]=="Required"
        minimum = re.search(r"\b(\d{1,2})\s*(?:\+|[-–]\s*\d{1,2})?\s*(?:years?|yrs?)\b",text)
        if minimum and (required or "+" in text or "at least" in text) and not re.search(r"\b(or|up to|max|maximum|less than)\b",text):
            if months and int(minimum[1])*12 > len(months):
                gaps.add("Minimum exceeds documented employment")
            else:
                checks.add("Verify relevant years")
        if required and req["category"]=="Qualification":
            tests = [pattern for pattern in (r"bachelor|b\.?\s?tech|b\.?sc",r"master|m\.?\s?tech|m\.?sc",r"ph\.?d|doctorate") if re.search(pattern,text)]
            if tests and not any(re.search(p,d,re.I) for p in tests for d in degrees):
                checks.add("Required credential or equivalent unverified")
            else:
                checks.add("Verify credential and subject")
        if required and req["category"]=="Eligibility":
            checks.add("Eligibility requires confirmation")
        if required and concepts(text)-skills and not re.search(r"\b(or|equivalent|such as)\b",text):
            checks.add("Required technology unverified")
        if required and match["status"]=="Missing":
            checks.add("Required evidence missing")
        if required and match["status"]=="Confirm" and req["category"]=="Skill":
            checks.add("Required skill needs confirmation")
    return dict(matched=statuses.count("Matched"), related=statuses.count("Related"),
                missing=statuses.count("Missing"), total=len(statuses),
                gaps=sorted(gaps), checks=sorted(checks))


def category(text):
    for label, pattern in [
        ("Eligibility", r"visa|sponsor|authori[sz]|citizen|eligible|eligibility|clearance|permit|notice period|right to work"),
        ("Location", r"location|hybrid|remote|on.?site|relocat|based in|office|time zone"),
        ("Qualification", r"degree|bachelor|master|ph\.?d|diploma|certifi|b\.?tech"),
        ("Experience", r"years?|yrs?|months?|experience|production|leadership|manag"),
    ]:
        if re.search(pattern, text, re.I):
            return label
    return "Skill" if concepts(text) else "Other"


def parse(posting):
    requirements = []
    priority = "Unclear"
    role = company = ""
    for raw in posting.splitlines():
        line = raw.strip(" \t-*•")
        if not line:
            continue
        meta = re.match(r"^(role|job title|position|title|company|employer)\s*:\s*(.+)", line, re.I)
        if meta:
            if meta[1].lower() in ("company", "employer"):
                company = meta[2]
            else:
                role = meta[2]
            continue
        if not requirements and not role and len(line)<100 and re.search(
                r"\b(engineer|developer|analyst|architect|designer|manager|scientist|specialist)$", line, re.I):
            role = line
            continue
        header = re.match(r"^(required(?: skills)?|requirements|must.haves?|minimum qualifications|"
                          r"preferred(?: qualifications| skills)?|nice.to.have|bonus|responsibilities|about us|skills|qualifications)(?:\s*:\s*|$)",line,re.I)
        if header:
            name = header[1].lower()
            if name.startswith(("preferred","nice","bonus")):
                priority = "Preferred"
            elif name.startswith(("must","required","requirements","minimum")):
                priority = "Required"
            else:
                priority = "Unclear"
            line = line[header.end():]
        for part in re.split(r";\s*|(?<=\.)\s+(?=[A-Z0-9])",line):
            if not part.strip():
                continue
            level = priority
            if re.search(r"\b(preferred|optional|bonus|not required|nice to have)\b",part,re.I):
                level = "Preferred"
            elif re.search(r"\b(must|required|mandatory|minimum)\b",part,re.I):
                level = "Required"
            pieces = re.split(r"\s*,\s*(?:and )?|\s+and\s+",part)
            # A bare acronym beside a known tool is a separate skill, even
            # outside the built-in vocabulary. Keep compound conditions intact.
            if not concepts(part) or not all(
                canonical(s) in concepts(s) or re.fullmatch(r"[A-Z][A-Z0-9]{1,11}", s.strip(" ."))
                for s in pieces
            ):
                pieces = [part]
            for piece in pieces:
                requirements.append(dict(text=piece.strip(), source=raw.strip(), priority=level, category=category(piece)))
    return {"role": role, "company": company, "requirements": requirements}


@lru_cache(maxsize=1)
def encoder():
    import onnxruntime as ort
    from tokenizers import Tokenizer
    root = Path(__file__).parent / "models"
    if not (root / "mini.onnx").is_file():
        root = Path(__file__).parent / ".venv"
    tokenizer = Tokenizer.from_file(str(root/"tokenizer.json"))
    tokenizer.enable_padding()
    tokenizer.enable_truncation(max_length=128)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    return tokenizer, ort.InferenceSession(str(root/"mini.onnx"), options, providers=["CPUExecutionProvider"])


def similarities(texts, count):
    import numpy as np
    tokenizer, model = encoder()
    vectors = []
    for start in range(0,len(texts),8):
        tokens = tokenizer.encode_batch(texts[start:start+8])
        inputs = {key:np.asarray([getattr(t,attr) for t in tokens],dtype=np.int64)
                  for key,attr in [("input_ids","ids"),("attention_mask","attention_mask"),("token_type_ids","type_ids")]}
        mask = inputs["attention_mask"][:,:,None]
        pooled = (model.run(None,inputs)[0]*mask).sum(axis=1)/mask.sum(axis=1)
        vectors.extend(pooled/np.maximum(np.linalg.norm(pooled,axis=1,keepdims=True),1e-9))
    return np.array(vectors[:count]) @ np.array(vectors[count:]).T


def evaluate(requirements, records, semantic=True):
    rows = [r for r in records if r["status"]=="Verified" and not r["private"] and r["kind"]!="Contact"]
    descriptions = [" ".join(r[k] for k in ("title","context","details","outcome")) for r in rows]
    scores = None
    if rows and requirements and semantic:
        try:
            scores = similarities([r["text"] for r in requirements]+descriptions,len(requirements))
        except Exception:
            # Optional local assets can be absent or incompatible. Never fetch a replacement.
            scores = None
    matches = []
    for n,req in enumerate(requirements):
        text = req["text"]
        skills = concepts(text)
        simple = canonical(re.sub(r"^(?:must have|required|proficient in)\s*:?\s*|\s+(?:required|preferred)\.?$","",text,flags=re.I))
        conflicting = any(skills & concepts(other["text"]) and NEGATIVE.search(other["text"])
                          for other in requirements if other is not req)
        ambiguous = bool(NEGATIVE.search(text) or re.search(r"\b(or|equivalent|ideally|possibly|may)\b",text,re.I))
        candidates = []
        reasons = []
        for i,(row,desc) in enumerate(zip(rows,descriptions)):
            terms = concepts(desc)
            exact = row["kind"]=="Skill" and canonical(row["title"])==simple and (
                simple in skills or req["category"] in ("Other","Skill") and len(simple.split())<=3)
            overlap = exact or bool(terms & skills)
            related = any(group & terms and group & skills for group in RELATED)
            score = float(scores[n,i]) if scores is not None else 0
            if not (overlap or related or score>=0.38):
                continue
            caution = ""
            if overlap and NEGATIVE.search(desc):
                caution = "Evidence includes a negative or conflicting statement."
            elif overlap and row["end"] and row["end"]!="Present" and int(row["end"][:4])<date.today().year-3:
                caution = "Evidence ended more than three calendar years ago. Confirm current use."
            if caution:
                reasons.append(caution)
            candidates.append((4 if caution else 3 if exact else 2 if overlap else 1 if related else 0,score,row))
        candidates.sort(key=lambda c:c[:2],reverse=True)
        direct = candidates and candidates[0][0]==3
        if conflicting:
            status,why="Confirm","Another clause mentions the same technology with negative wording. Check both statements."
        elif reasons or ambiguous:
            status,why="Confirm", reasons[0] if reasons else "Check alternatives, negation or conditional wording before deciding."
        elif req["category"] in ("Eligibility","Location","Qualification","Experience"):
            status="Confirm"
            why={
                "Eligibility":"Confirm the employer’s eligibility terms directly. Work history cannot establish authorization.",
                "Location":"Check the stated workplace and schedule against your current availability.",
                "Qualification":"Check the credential and any accepted equivalent against your education records.",
                "Experience":"Confirm duration, responsibility and setting. A technology mention alone cannot establish them.",
            }[req["category"]]
        elif direct:
            status,why="Matched","The verified skill names this exact technology or a recognized alias."
        elif candidates:
            status="Related"
            why={2:"A technology appears in your evidence. Check the remaining conditions.",
                 1:"A related tool appears in your evidence. It cannot verify the requested tool.",
                 0:"MiniLM found a similar example. Review the excerpt before relying on it."}[candidates[0][0]]
        else:
            status,why="Missing","No supporting verified evidence found. This does not establish that you lack the skill."
        matches.append(dict(status=status,why=why,evidence=[c[2] for c in candidates[:3]]))
    return {"matches":matches,"semantic":scores is not None}
