"""Private workspace setup. Optional consented planning and local conversation history."""
import hashlib
import os
import re
import json
from typing import Literal
import time
from datetime import date, datetime, UTC
from threading import Lock
from urllib.parse import quote
from uuid import UUID, uuid4

from fastapi import HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, SecretStr


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lite: str = Field(pattern=r"^gemini-[0-9.]+-flash-lite(-preview)?$", max_length=64)
    flash: str = Field(pattern=r"^gemini-[0-9.]+-flash(-preview)?$", max_length=64)


class Diagnostic(Settings):
    key: SecretStr = SecretStr("")
    consent: bool


def store_resume(engine, raw, name, kind):
    name = name.strip()
    if (not name.lower().endswith("." + kind) or len(name) > 180 or
            any(c in name for c in "/\\:") or not name.isprintable()):
        raise HTTPException(422, "Rename the file and try again.")
    with engine.begin() as db:
        db.exec_driver_sql(
            "INSERT INTO resumes VALUES(?,?,?,?,?) ON CONFLICT(digest) DO NOTHING",
            (str(uuid4()), name, hashlib.sha256(raw).hexdigest(), bytes(raw),
             datetime.now(UTC).isoformat()))


def vault():
    try:
        import keyring
        backend = keyring.get_keyring()
        if type(backend).__module__ in {
            "keyring.backends.Windows", "keyring.backends.macOS",
            "keyring.backends.SecretService", "keyring.backends.kwallet"
        }:
            return backend
    except Exception:
        pass
    raise HTTPException(503, "Unlock a supported OS credential store and restart setup.")


def diagnostic(key, model):
    from google import genai
    from google.genai import types

    options = types.HttpOptions(
        base_url="https://generativelanguage.googleapis.com", timeout=15000,
        retry_options=types.HttpRetryOptions(attempts=1))
    with genai.Client(vertexai=False, api_key=key, http_options=options) as client:
        reply = client.models.generate_content(
            model=model, contents="Return JSON with ready set to true.",
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_json_schema={"type": "object", "properties": {
                    "ready": {"type": "boolean"}}, "required": ["ready"]}))
        import json
        return json.loads(reply.text).get("ready") is True


class ChatLine(BaseModel):
    mine: bool
    text: str = Field(min_length=1, max_length=1000)


class PlanRequest(BaseModel):
    consent: Literal[True]
    text: str = Field(min_length=1, max_length=180)
    goal: str = Field(default="", max_length=220)
    phase: Literal["idle", "search", "location", "posting", "queue",
                   "browser", "receipt", "done", "blocked"]
    paused: bool
    candidates: int = Field(default=0, ge=0, le=3)
    review_count: int = Field(default=0, ge=0, le=3)
    verification_needed: bool = False


# Only vocabulary from this fixed dictionary and explicit LPA amounts can
# leave the machine. Unknown nouns become reversible, request-local symbols.
PUBLIC_WORDS = set("""
a an any all am and application applications apply around as at avoid backend back
based bengaluru bangalore below blr but by can chennai city cloud continue could
current data delhi developer developers devops do don't engineer engineering entry
exclude excluding experience find for form fresh fresher from frontend full go
graduate have help here hybrid hyd hyderabad i in include india internship java
job jobs junior keep last least level like list location look looking lpa management
match matches me minimum more move mumbai my near need next no not nothing of
on only open openings or other over pause please position positions prefer prepare
previous product progress pune python qa relevant remote resume retry role roles
same save search senior show site skip software stack start status stop switch
than that the them these this to try up vacancies want what where with without
work would you instead also now salary under above lower higher less pay lakhs
interview practice studying study review questions mock revise coaching learn tomorrow
messages reminder email follow up reply recruiter referral letter cover history prepare
rehearse preparation draft write answer resume refresh scheduled morning daily hourly
hai mein ke liye chahiye dhundo karo se kam nahi mujhe
""".split())


def propose(key, model, body):
    from google import genai
    from google.genai import types

    symbols = {}

    def mask(text):
        tokens = []
        for word in re.findall(r"[\w+#]+(?:[.][\w+#]+)*|[,?!-]", text.lower()):
            if word in PUBLIC_WORDS or word in {",", "?", "!", "-"}:
                tokens.append(word)
            elif re.fullmatch(r"\d{1,3}(?:\.\d{1,2})?", word) and re.search(
                    r"\b" + re.escape(word) + r"\s+lpa\b", text.lower()):
                tokens.append(word)
            else:
                tokens.append(symbols.setdefault(word, f"term{len(symbols)}"))
        return " ".join(tokens)

    payload = {"instruction": mask(body.text), "previous_search": mask(body.goal),
               "stage": body.phase, "paused": body.paused,
               "remaining_candidates": body.candidates, "pending_forms": body.review_count,
               "manual_verification": body.verification_needed}
    specs = {
        "discover": "Search employer boards. Preserve constraints on follow-ups.",
        "prepare": "Request human approval to prepare the current shortlist.",
        "inspect": "Return to the prepared form for final human review.",
        "status": "Read current progress and queue counts.",
        "pause": "Pause an active search.",
        "practice": "Open interview coaching, mock questions or study plan for an existing job.",
        "materials": "Open the jobs list for drafting outreach, cover letters or replies, never send.",
        "reminders": "List follow-ups on saved applications.",
        "history": "Read application outcomes and current stages.",
        "next": "Show the next ranked posting.",
        "clarify": "Ask for a clearer goal or unsupported constraint.",
    }
    declarations = []
    for name, description in specs.items():
        tool = {"name": name, "description": description}
        if name == "discover":
            tool["parameters"] = {"type": "OBJECT", "properties": {
                k: {"type": "STRING", "description": v} for k, v in {
                    "role": "Title keywords without jobs or roles",
                    "city": "One city or remote",
                    "mode": "remote, hybrid or on-site",
                    "skill": "Single required skill",
                    "exclude": "senior, junior, internship or management",
                    "minimum": "Explicit minimum LPA as digits"
                }.items()}, "required": ["role", "city"]}
        declarations.append(tool)
    config = types.GenerateContentConfig(
        temperature=0, tools=[types.Tool(function_declarations=declarations)],
        tool_config=types.ToolConfig(function_calling_config={"mode": "ANY"}),
        automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
        system_instruction=(
            "For follow-ups about a pending form use inspect. If a login or verification "
            "is needed it must be completed by the applicant. Use prepare only when "
            "remaining_candidates is positive. "
            "Choose one function for the user's current instruction. termN symbols "
            "are opaque nouns; copy them exactly. Never guess. For a new goal "
            "including preparation choose discover first. For edits inherit all "
            "unchanged filters. Clarify if anything cannot be represented or "
            "submission is requested. Copy keywords exactly from the input."))
    options = types.HttpOptions(base_url="https://generativelanguage.googleapis.com",
                                timeout=12000, retry_options=types.HttpRetryOptions(attempts=1))
    with genai.Client(vertexai=False, api_key=key, http_options=options) as client:
        reply = client.models.generate_content(model=model, contents=json.dumps(payload), config=config)
    calls = reply.function_calls or []
    if len(calls) != 1 or calls[0].name not in specs:
        raise ValueError()
    name, args = calls[0].name, dict(calls[0].args or {})
    if name != "discover":
        if args:
            raise ValueError()
        return {"tool": name}
    if args.keys() - {"role", "city", "mode", "skill", "exclude", "minimum"}:
        raise ValueError()
    reverse = {v: k for k, v in symbols.items()}
    source = (payload["instruction"] + " " + payload["previous_search"]).split()

    def phrase(field, pattern):
        value = args.get(field, "").lower().strip()
        if not value:
            return ""
        if any(w not in source for w in value.replace("on-site", "on - site").split()):
            raise ValueError()
        value = " ".join(reverse.get(w, w) for w in value.split())
        if not re.fullmatch(pattern, value):
            raise ValueError()
        return value

    role = phrase("role", r"[\w .+#-]{2,60}")
    city = phrase("city", r"[^\W\d_][^\W\d_ ]*(?: [^\W\d_]+){0,3}")
    mode = phrase("mode", "remote|hybrid|on-site")
    skill = phrase("skill", r"[\w.+#]{1,30}")
    avoid = phrase("exclude", "senior|junior|internship|management")
    pay = phrase("minimum", r"\d{1,3}(?:\.\d{1,2})?")
    if not role or not city or ("lpa" in source and not pay):
        return {"tool": "clarify"}
    goal = "find " + (mode + " " if mode else "") + role + " jobs in " + city
    if skill:
        goal += " with " + skill
    if avoid:
        goal += " exclude " + avoid
    if pay:
        goal += " minimum " + pay + " LPA"
    return {"tool": "discover", "goal": goal, "filters":dict(
        role=role,city=city,mode=mode.replace("-",""),skill=skill,minimum=float(pay or 0),
        junior=avoid=="senior",exclude="" if avoid=="senior" else avoid)}


def install_setup(app, engine, api, folder):
    account = hashlib.sha256(str(folder.resolve()).encode()).hexdigest()
    lock = Lock()

    @app.get(api + "/conversation")
    def history():
        with engine.connect() as db:
            return [{"mine": bool(r.mine), "text": r.text} for r in db.exec_driver_sql(
                "SELECT mine,text FROM conversation ORDER BY id")]

    @app.delete(api + "/conversation")
    def clear_history():
        with engine.begin() as db:
            db.exec_driver_sql("DELETE FROM conversation")

    @app.post(api + "/conversation")
    def remember(line: ChatLine):
        if re.search(r"AIza|api.?key|password|bearer |@|(?:\d[ -]?){9}", line.text, re.I):
            return
        with engine.begin() as db:
            db.exec_driver_sql("INSERT INTO conversation(mine,text) VALUES(?,?)",
                               (line.mine, line.text))
            db.exec_driver_sql("DELETE FROM conversation WHERE id NOT IN "
                               "(SELECT id FROM conversation ORDER BY id DESC LIMIT 40)")

    limit=os.getenv("APPLYPILOT_GEMINI_DAILY_LIMIT","50")
    cap=min(int(limit),1000) if re.fullmatch(r"[0-9]{1,4}",limit) else 50

    def with_model(callback, hard=False):
        with lock:
            try:
                key = vault().get_password("ApplyPilot", account)
                if not key:
                    return {"tool": "local"}
                with engine.begin() as db:
                    lite, flash, retry = db.exec_driver_sql(
                        "SELECT lite,flash,retry_after FROM assistant_settings").one()
                    model = flash if hard else lite
                    used=db.exec_driver_sql("SELECT attempts FROM assistant_usage WHERE day=?",
                                               (date.today().isoformat(),)).scalar() or 0
                    if used>=cap or retry > time.time():
                        return {"tool": "local"}
                    db.exec_driver_sql("INSERT INTO assistant_usage VALUES(?,1) ON CONFLICT(day) "
                                       "DO UPDATE SET attempts=attempts+1", (date.today().isoformat(),))
                return callback(key, model)
            except Exception as exc:
                if getattr(exc, "code", None) == 429:
                    with engine.begin() as db:
                        db.exec_driver_sql("UPDATE assistant_settings SET retry_after=?",
                                           (int(time.time()) + 300,))
                return {"tool": "local"}

    @app.post(api + "/agent/plan")
    def plan(body: PlanRequest):
        return with_model(lambda key, model: propose(key, model, body))

    # Cache only bounded decisions, never source text, screenshot bytes or keys.
    decisions = {}

    def reason(prompt, payload, schema, *, hard=False, image=None):
        data = json.dumps(payload, sort_keys=True)
        digest = hashlib.sha256((prompt+data).encode() + (image or b"")).digest()

        def ask(key, model):
            from google import genai
            from google.genai import types
            opts = types.HttpOptions(base_url="https://generativelanguage.googleapis.com",
                                     timeout=18000, retry_options=types.HttpRetryOptions(attempts=1))
            content = [data]
            if image:
                content.append(types.Part.from_bytes(data=image, mime_type="image/png"))
            with genai.Client(vertexai=False, api_key=key, http_options=opts) as client:
                result = client.models.generate_content(model=model, contents=content,
                    config=types.GenerateContentConfig(temperature=0, system_instruction=prompt,
                        response_mime_type="application/json", response_json_schema=schema))
            return json.loads(result.text)

        cached = decisions.get(digest)
        if cached and time.monotonic() - cached[0] < 600:
            return cached[1]
        result = with_model(ask, hard)
        if isinstance(result, dict) and "tool" not in result:
            if len(decisions) >= 48:
                decisions.pop(next(iter(decisions)), None)
            decisions[digest] = (time.monotonic(), result)
            return result
        return {}

    app.state.reason = reason

    @app.get(api + "/resumes")
    def resumes():
        with engine.connect() as db:
            return [dict(row) for row in db.exec_driver_sql(
                "SELECT id,name,length(content) AS size,created FROM resumes ORDER BY created DESC"
            ).mappings()]

    @app.get(api + "/resumes/{key}")
    def download(key: UUID):
        with engine.connect() as db:
            row = db.exec_driver_sql("SELECT name,content FROM resumes WHERE id=?", (str(key),)).first()
            if not row:
                raise HTTPException(404, "Resume no longer available.")
            return Response(row.content, media_type="application/octet-stream", headers={
                "Content-Disposition": "attachment; filename*=UTF-8''" + quote(row.name),
                "X-Content-Type-Options": "nosniff"})

    @app.delete(api + "/resumes/{key}")
    def remove(key: UUID):
        with engine.begin() as db:
            db.exec_driver_sql("DELETE FROM resumes WHERE id=?", (str(key),))

    @app.get(api + "/gemini")
    def status():
        with engine.connect() as db:
            settings = dict(db.exec_driver_sql(
                "SELECT lite,flash,retry_after FROM assistant_settings").mappings().one())
            count = db.exec_driver_sql("SELECT attempts FROM assistant_usage WHERE day=?",
                                       (date.today().isoformat(),)).scalar() or 0
        try:
            import importlib.util
            if not importlib.util.find_spec("google.genai"):
                raise ImportError
            saved = bool(vault().get_password("ApplyPilot", account))
        except Exception:
            saved = None
        return {**settings, "attempts": count, "limit":cap, "saved": saved}

    @app.delete(api + "/gemini")
    def forget():
        with lock:
            try:
                vault().delete_password("ApplyPilot", account)
                decisions.clear()
            except Exception:
                raise HTTPException(503, "Could not remove the key. Check your OS credential store.") from None

    @app.post(api + "/gemini/test")
    def test(body: Diagnostic):
        if not body.consent:
            raise HTTPException(422, "Review the Gemini privacy notice before testing.")
        with lock:
            store = vault()
            try:
                key = body.key.get_secret_value().strip() or store.get_password("ApplyPilot", account)
            except Exception:
                raise HTTPException(503, "Unlock your OS credential store.") from None
            if not key or len(key) > 512 or not key.isascii() or not key.isprintable():
                raise HTTPException(422, "Enter your Google AI Studio API key.")
            with engine.begin() as db:
                db.exec_driver_sql("BEGIN IMMEDIATE")
                if db.exec_driver_sql("SELECT retry_after FROM assistant_settings").scalar() > time.time():
                    raise HTTPException(429, "Please wait before retrying. Local features still work.")
                db.exec_driver_sql("INSERT INTO assistant_usage VALUES(?,1) ON CONFLICT(day) "
                                   "DO UPDATE SET attempts=attempts+1", (date.today().isoformat(),))
            try:
                ok = diagnostic(key, body.lite)
            except Exception as exc:
                if getattr(exc, "code", None) == 429:
                    with engine.begin() as db:
                        db.exec_driver_sql("UPDATE assistant_settings SET retry_after=?", (int(time.time())+60,))
                    raise HTTPException(429, "Gemini quota reached. Wait at least a minute or check your daily quota.") from None
                ok = False
            if not ok:
                raise HTTPException(502, "Test failed. Check the key, model availability and connection. No changes saved.")
            try:
                store.set_password("ApplyPilot", account, key)
            except Exception:
                raise HTTPException(503, "Test succeeded but the OS could not save the key.") from None
            with engine.begin() as db:
                db.exec_driver_sql("UPDATE assistant_settings SET lite=?,flash=?,retry_after=0",
                                   (body.lite, body.flash))
            return {"ok": True}
