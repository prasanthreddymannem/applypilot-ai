"""Private workspace setup. Only a fixed diagnostic leaves this machine."""
import hashlib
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


def install_setup(app, engine, api, folder):
    account = hashlib.sha256(str(folder.resolve()).encode()).hexdigest()
    lock = Lock()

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
        return {**settings, "attempts": count, "saved": saved}

    @app.delete(api + "/gemini")
    def forget():
        with lock:
            try:
                vault().delete_password("ApplyPilot", account)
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
