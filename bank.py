import hashlib
from urllib.parse import unquote
from onboarding import install_setup, store_resume
from pairing import CONTACTS, contact_field
import re
from pairing import install_pairing
from applications import Application, applications, install
import hmac
import json
import secrets
import time
import subprocess
import sqlite3
from contextlib import closing
from threading import Lock
from starlette.concurrency import run_in_threadpool
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid4
from alembic import command
from alembic.config import Config

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, AwareDatetime, model_validator
from sqlalchemy import create_engine, event
from sqlalchemy.exc import OperationalError

ORIGIN = "http://127.0.0.1:8765"
API = "/api/v1"
PARSER_IMAGE = "applypilot-parser:m2.1"
passwords = PasswordHasher()


class Entry(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Literal["Skill", "Experience", "Project", "Achievement", "Story", "Contact", "Education"]
    title: str = Field(min_length=1, max_length=120)
    context: str = Field(max_length=160, default="")
    details: str = Field(min_length=1, max_length=5000)
    source: str = Field(min_length=1, max_length=500)
    private: bool = False
    start: str = Field(default="", pattern=r"^$|^[1-9]\d{3}(-(0[1-9]|1[012]))?$")
    end: str = Field(default="", pattern=r"^$|^Present$|^[1-9]\d{3}(-(0[1-9]|1[012]))?$")
    outcome: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def validate_dates(self):
        if self.end and (not self.start or self.end[:4] < self.start[:4] or
                         len(self.end) == 7 and self.end < self.start):
            raise ValueError("Check the starting and ending dates.")
        if self.kind == "Experience" and not self.context:
            raise ValueError("Employer is required.")
        return self


class Selection(Entry):
    excerpt: str = Field(min_length=1, max_length=5000)


class Interview(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    field: str
    topic: str = Field(default="", max_length=120)
    answer: str = Field(min_length=1, max_length=5000)
    share: bool = False
    confirmed: bool


class ImportBatch(BaseModel):
    request_id: UUID
    selected: list[Selection] = Field(min_length=1, max_length=250)


class Revision(Entry):
    excerpt: str = Field(default="", max_length=5000)
    version: int = Field(ge=1)
    status: Literal["Pending", "Verified", "Withdrawn"]
    changed: AwareDatetime

    def content(self):
        return self.model_dump(include=set(Entry.model_fields))


class Archive(BaseModel):
    jobs: dict[UUID, Application] = Field(default_factory=dict)
    schema_version: Literal[1]
    records: dict[UUID, list[Revision]]

    @model_validator(mode="after")
    def history(self):
        for history in self.records.values():
            if not history:
                raise ValueError("Empty history")
            for index, row in enumerate(history):
                if row.version != index + 1:
                    raise ValueError("Invalid version")
                if row.status != "Pending":
                    previous = history[index - 1]
                    if not index or previous.content() != row.content():
                        raise ValueError("Invalid verification history")
                    if (row.status == "Withdrawn") != (previous.status == "Verified"):
                        raise ValueError("Invalid transition")
        return self


class Credentials(BaseModel):
    password: str = Field(min_length=12, max_length=256)
    code: str = ""


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def migrate(conn):
    config = Config()
    config.set_main_option("script_location", str(Path(__file__).parent / "migrations"))
    config.attributes["connection"] = conn
    command.upgrade(config, "head")


def identity(row, *, import_skill=False):
    fields = [row.kind, row.title]
    if row.kind != "Skill" or not import_skill:
        fields.extend([row.context, row.start, row.end, row.details, row.outcome])
    return tuple(" ".join(field.casefold().split()) for field in fields)


def reject_duplicate(db, entry, exclude=None):
    signature = identity(entry)
    current = db.exec_driver_sql(
        "SELECT id,payload FROM revisions WHERE (id,version) IN "
        "(SELECT id,max(version) FROM revisions GROUP BY id)"
    )
    for ident, raw in current:
        if ident != str(exclude) and identity(Revision.model_validate_json(raw)) == signature:
            raise HTTPException(409, "This record already exists. Edit the existing record or provide distinct details.")


def create_app(folder: Path):
    folder.mkdir(exist_ok=True, parents=True)
    engine = create_engine("sqlite:///" + str(folder / "bank.sqlite3"))

    @event.listens_for(engine, "connect")
    def configure(db, _):
        db.execute("PRAGMA busy_timeout=5000")
        db.execute("PRAGMA secure_delete=ON")
        db.execute("PRAGMA foreign_keys=ON")

    app = FastAPI(docs_url=None, redoc_url=None)
    app.state.engine = engine
    with engine.begin() as conn:
        conn.exec_driver_sql("PRAGMA journal_mode=WAL")
        conn.exec_driver_sql("BEGIN IMMEDIATE")
        prior = conn.exec_driver_sql("PRAGMA user_version").scalar()
        if prior in (1, 2, 3):
            # Use a separate reader to include committed WAL pages while writes are locked.
            backup = folder / (f"pre-m{prior+1}-" + uuid4().hex + ".sqlite3")
            with closing(sqlite3.connect(folder / "bank.sqlite3")) as source, \
                    closing(sqlite3.connect(backup)) as target:
                source.backup(target)
                if target.execute("PRAGMA integrity_check").fetchone() != ("ok",):
                    raise RuntimeError("Cannot verify pre-migration backup")
        migrate(conn)
        app.state.setup = None if conn.exec_driver_sql("SELECT hash FROM owner").first() else secrets.token_hex(6)

    @app.exception_handler(RequestValidationError)
    async def invalid(request, exc):
        error = exc.errors()[0]
        return JSONResponse({"detail": f"{error['loc'][-1]}: {error['msg']}"}, 422)

    @app.exception_handler(OperationalError)
    async def busy(request, exc):
        return JSONResponse({"detail": "Storage unavailable. Check disk space and retry."}, 503)

    @app.middleware("http")
    async def protect(request: Request, call_next):
        write = request.method != "GET"
        path = request.url.path
        extension = path.startswith(API+"/extension/")
        origin = request.headers.get("origin","")
        if extension and (request.method != "POST" or not re.fullmatch(r"chrome-extension://[a-p]{32}",origin)):
            return JSONResponse({"detail":"Invalid extension origin"},403)
        if request.headers.get("host") != ORIGIN.split("//")[1] or (
            write and not extension and origin != ORIGIN
        ):
            return JSONResponse({"detail": "Invalid origin"}, 403)
        if path.startswith(API) and not extension:
            token = request.cookies.get("pilot", "")
            request.state.token = digest(token)
            with engine.connect() as db:
                request.state.logged = bool(db.exec_driver_sql(
                    "SELECT 1 FROM sessions WHERE token=? AND expires>?",
                    (request.state.token, time.time())).first())
            if path not in (API+"/state", API+"/sessions", API+"/setup"):
                if not request.state.logged:
                    return JSONResponse({"detail": "Session expired. Sign in again."}, 401)
                if write and request.headers.get("x-pilot") != digest("csrf"+token):
                    return JSONResponse({"detail": "Refresh and retry."}, 403)
        result = await call_next(request)
        result.headers["Cache-Control"] = "no-store"
        result.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'; object-src 'none'"
        return result

    @app.get(API+"/state")
    def state(request: Request):
        return {"setup": bool(app.state.setup), "logged": request.state.logged,
                "csrf": digest("csrf"+request.cookies["pilot"]) if request.state.logged else ""}

    failures = []

    def authenticate(db, password):
        failures[:] = [t for t in failures if time.monotonic()-t < 60]
        if len(failures) >= 6:
            raise HTTPException(429, "Try again in one minute.")
        try:
            passwords.verify(db.exec_driver_sql("SELECT hash FROM owner").scalar_one(), password)
        except VerifyMismatchError:
            failures.append(time.monotonic())
            raise HTTPException(401, "Incorrect password.")

    @app.post(API+"/setup")
    @app.post(API+"/sessions")
    def login(request: Request, body: Credentials, response: Response):
        setup = request.url.path.endswith("/setup")
        token = secrets.token_urlsafe()
        with engine.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            if setup:
                if not body.password.strip():
                    raise HTTPException(422, "Choose a password containing more than whitespace.")
                if not app.state.setup or not hmac.compare_digest(body.code.encode(), app.state.setup.encode()):
                    raise HTTPException(403, "Check the setup code in your terminal.")
                db.exec_driver_sql("INSERT INTO owner VALUES(1,?)", (passwords.hash(body.password),))
            elif app.state.setup:
                raise HTTPException(409, "Set up your workspace first.")
            else:
                authenticate(db, body.password)
            db.exec_driver_sql("DELETE FROM sessions WHERE expires<=?", (time.time(),))
            db.exec_driver_sql("INSERT INTO sessions VALUES(?,?)", (digest(token), time.time()+28800))
        app.state.setup = None
        response.set_cookie("pilot", token, httponly=True, samesite="strict", max_age=28800)
        return {"csrf": digest("csrf"+token)}

    @app.delete(API+"/sessions/current")
    def logout(request: Request, response: Response):
        end_pairings(request.state.token)
        with engine.begin() as db:
            db.exec_driver_sql("DELETE FROM sessions WHERE token=?", (request.state.token,))
        response.delete_cookie("pilot")

    def save(db, key, row):
        db.exec_driver_sql("INSERT INTO revisions VALUES(?,?,?)",
                           (str(key), row.version, row.model_dump_json()))

    def latest(db, key):
        return db.exec_driver_sql("SELECT payload FROM revisions WHERE id=? ORDER BY version DESC LIMIT 1",
                                  (str(key),)).scalar()

    @app.get(API+"/evidence")
    def entries():
        with engine.connect() as db:
            rows = db.exec_driver_sql("""SELECT id,payload FROM revisions WHERE (id,version) IN
                (SELECT id,max(version) FROM revisions GROUP BY id)""")
            return {key: json.loads(payload) for key, payload in rows}

    parser_lock = Lock()

    def parser_ready():
        try:
            local = subprocess.run(
                ["docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"],
                capture_output=True, text=True, timeout=6,
            )
            if not local.stdout.strip().startswith(("npipe://", "unix://")):
                return "unavailable"
            result = subprocess.run(
                ["docker", "image", "inspect", PARSER_IMAGE],
                capture_output=True, timeout=8,
            )
            if result.returncode == 0:
                return "ready"
            if b"no such image" in result.stderr.lower() or b"no such object" in result.stderr.lower():
                return "install"
        except (OSError, subprocess.TimeoutExpired):
            pass
        return "unavailable"

    @app.get(API+"/imports/status")
    def import_status():
        return {"status":parser_ready()}

    @app.post(API+"/imports/prepare")
    def prepare_parser():
        if not parser_lock.acquire(blocking=False):
            raise HTTPException(429, "File setup is already in progress.")
        try:
            if parser_ready()=="install":
                subprocess.run(["docker","build","-t",PARSER_IMAGE,
                                str(Path(__file__).parent/"parser")],
                               capture_output=True, timeout=240, check=True)
            if parser_ready()!="ready":
                raise HTTPException(503, "Start Docker Desktop, then try again or paste your resume.")
            return {"status":"ready"}
        except (OSError, subprocess.SubprocessError):
            raise HTTPException(503,"File setup failed. Check Docker and your connection or paste text.")
        finally:
            parser_lock.release()

    @app.post(API+"/imports/{kind}/extract")
    async def extract(request: Request, kind: Literal["pdf", "docx"]):
        if not parser_lock.acquire(blocking=False):
            raise HTTPException(429, "Another document is being read. Try again shortly.")
        try:
            raw = bytearray()
            async for chunk in request.stream():
                raw.extend(chunk)
                if len(raw) > 10 * 1024**2:
                    raise HTTPException(413, "Choose a file under 10 MiB.")
            name = "applypilot-" + uuid4().hex
            if await run_in_threadpool(parser_ready)!="ready":
                raise HTTPException(503,"File import is unavailable. Check Docker Desktop or paste text.")
            args = ["docker", "run", "--rm", "--pull=never", "--name", name,
                    "--network=none", "--read-only", "--cap-drop=ALL", "--log-driver=none",
                    "--security-opt=no-new-privileges", "--memory=512m", "--memory-swap=512m",
                    "--pids-limit=32", "--cpus=1", "-i", PARSER_IMAGE, kind]
            try:
                result = await run_in_threadpool(subprocess.run, args, input=bytes(raw),
                                                 capture_output=True, timeout=20)
            except subprocess.TimeoutExpired:
                await run_in_threadpool(subprocess.run, ["docker", "kill", name],
                                        capture_output=True, timeout=10)
                raise HTTPException(408, "Parsing took too long. Paste the text instead.")
            except OSError:
                raise HTTPException(503, "Docker unavailable. Paste the text instead.")
            if result.returncode == 125:
                raise HTTPException(503, "Start Docker Desktop and build the parser image, or paste text.")
            if result.returncode:
                raise HTTPException(422, "Unreadable file. Check for encryption, damage or an oversized document.")
            lines = json.loads(result.stdout)
            if not lines:
                raise HTTPException(422, "No readable text. For a scan, paste transcribed text instead.")
            if "x-save-resume" in request.headers:
                await run_in_threadpool(store_resume, engine, raw,
                                        unquote(request.headers["x-save-resume"]), kind)
            return lines
        finally:
            parser_lock.release()

    @app.post(API+"/imports/commit")
    def commit(batch: ImportBatch):
        fingerprint = digest(batch.model_dump_json())
        request_id = str(batch.request_id)
        with engine.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            receipt = db.exec_driver_sql(
                "SELECT digest,added FROM import_receipts WHERE request_id=?", (request_id,)
            ).first()
            if receipt:
                if receipt.digest != fingerprint:
                    raise HTTPException(409, "This review was already saved. Refresh the bank.")
                return {"added": receipt.added}
            known = {identity(Revision.model_validate_json(row[0]), import_skill=True) for row in db.exec_driver_sql(
                "SELECT payload FROM revisions WHERE (id,version) IN "
                "(SELECT id,max(version) FROM revisions GROUP BY id)")}
            added = 0
            for item in batch.selected:
                signature = identity(item, import_skill=True)
                if signature in known:
                    continue
                key = uuid4()
                for version, status in enumerate(("Pending", "Verified"), 1):
                    save(db, key, Revision(**item.model_dump(), version=version,
                                           status=status, changed=datetime.now(UTC)))
                known.add(signature)
                added += 1
            db.exec_driver_sql("INSERT INTO import_receipts VALUES(?,?,?)",
                               (request_id, fingerprint, added))
            return {"added": added}

    @app.get(API+"/evidence/{key}")
    def history(key: UUID):
        with engine.connect() as db:
            rows = db.exec_driver_sql("SELECT payload FROM revisions WHERE id=? ORDER BY version DESC", (str(key),))
            return [json.loads(row[0]) for row in rows] or missing()

    def missing():
        raise HTTPException(404, "Evidence no longer exists.")

    @app.post(API+"/evidence")
    def add(request: Request, body: Entry):
        try:
            key = UUID(request.headers.get("idempotency-key", ""))
        except ValueError:
            raise HTTPException(422, "Provide a unique request ID.")
        with engine.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            existing = latest(db, key)
            if existing:
                row = Revision.model_validate_json(existing)
                if row.version == 1 and row.content() == body.model_dump():
                    return row
                raise HTTPException(409, "This request ID was already used.")
            reject_duplicate(db,body)
            row = Revision(**body.model_dump(), version=1, changed=datetime.now(UTC), status="Pending")
            save(db, key, row)
            return row

    @app.patch(API+"/evidence/{key}")
    @app.post(API+"/evidence/{key}/confirm")
    @app.post(API+"/evidence/{key}/withdraw")
    @app.delete(API+"/evidence/{key}")
    def change(request: Request, key: UUID, body: Entry | None = None):
        with engine.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            old = Revision.model_validate_json(latest(db, key) or missing())
            if request.headers.get("if-match") != str(old.version):
                raise HTTPException(412, "A newer version exists. Copy your edits and reopen the record.")
            if request.method == "DELETE":
                db.exec_driver_sql("DELETE FROM revisions WHERE id=?", (str(key),))
                return
            data = old.content()
            if request.method == "PATCH":
                if not body or body.model_dump() == data:
                    raise HTTPException(422, "Make a change before saving.")
                reject_duplicate(db,body,key)
                data = body.model_dump()
                status = "Pending"
            else:
                confirm = request.url.path.endswith("/confirm")
                if confirm == (old.status == "Verified"):
                    raise HTTPException(409, "Invalid verification change.")
                status = "Verified" if confirm else "Withdrawn"
            row = Revision(**data, excerpt=old.excerpt, version=old.version+1, changed=datetime.now(UTC), status=status)
            save(db, key, row)
            return row

    @app.post(API+"/exports")
    def export(body: Credentials):
        with engine.connect() as db:
            db.exec_driver_sql("BEGIN")
            authenticate(db, body.password)
            records = {}
            for key, payload in db.exec_driver_sql("SELECT id,payload FROM revisions ORDER BY version"):
                records.setdefault(key, []).append(json.loads(payload))
            return {"schema_version": 1, "records": records, "jobs": applications(db)}

    @app.post(API+"/restores")
    def restore(credentials: Credentials, archive: Archive):
        with engine.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            authenticate(db, credentials.password)
            if applications(db) or db.exec_driver_sql("SELECT 1 FROM revisions LIMIT 1").first():
                raise HTTPException(409, "Restore requires an empty bank.")
            for key, rows in archive.records.items():
                for row in rows:
                    save(db, key, row)
            for key,job in archive.jobs.items():
                db.exec_driver_sql("INSERT INTO applications VALUES(?,?)",(str(key),job.model_dump_json()))
        return {"count": len(archive.records)}

    install_setup(app, engine, API, folder)

    @app.post(API+"/interview")
    def interview(body: Interview):
        field = body.field
        if not body.confirmed or field not in (*CONTACTS, "skill experience", "country authorization",
                                                "screening question", "diversity preference"):
            raise HTTPException(422, "Review and confirm this answer first.")
        specific = field in ("skill experience", "country authorization", "screening question")
        if specific and not body.topic:
            raise HTTPException(422, "Specify the skill, country or question.")
        contact = field in CONTACTS
        if contact and len(body.answer) > 120:
            raise HTTPException(422, "Use up to 120 characters for contact details.")
        context = field if not specific else field + " · " + body.topic
        if field == "email" and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", body.answer):
            raise HTTPException(422, "Check the email address.")
        if field in ("github", "linkedin", "website", "portfolio") and not re.fullmatch(r"https://[^\s/]+.*", body.answer):
            raise HTTPException(422, "Enter an https:// link.")
        entry = Entry(kind="Contact" if contact else "Story", title=body.answer if contact else field.title(),
                      details=body.answer, context=context, private=not contact or not body.share,
                      source="Confirmed in setup interview")
        key = uuid4()
        with engine.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            for (raw,) in db.exec_driver_sql("SELECT payload FROM revisions WHERE (id,version) IN "
                                             "(SELECT id,max(version) FROM revisions GROUP BY id)"):
                row = json.loads(raw)
                if row["kind"] == entry.kind and row["status"] != "Withdrawn" and (
                    contact_field(row) == field if contact else row["context"].casefold() == context.casefold()
                ):
                    raise HTTPException(409, "Already in your bank. Edit the existing entry there.")
            for version, status in enumerate(("Pending", "Verified"), 1):
                save(db, key, Revision(**entry.model_dump(), version=version,
                                       changed=datetime.now(UTC), status=status))
        return {"id": str(key)}

    install(app,engine,API)
    def save_profile(db, key, body, kind):
        try:
            entry = Entry(kind=kind, context=body.field.title() if kind=="Contact" else body.context,
                          title=body.value, details=body.details.strip() or body.value,
                          start=body.start, end=body.end, source="Candidate approved in Chrome profile")
        except ValueError:
            raise HTTPException(422, "Check the dates and required fields. Use YYYY or YYYY-MM.")
        reject_duplicate(db, entry, key)
        for offset, status in enumerate(("Pending", "Verified"), 1):
            save(db, key, Revision(**entry.model_dump(), version=body.version+offset,
                                  changed=datetime.now(UTC), status=status))

    end_pairings=install_pairing(app,engine,API,save_profile)
    app.mount("/", StaticFiles(directory=Path(__file__).parent / "dist", html=True, check_dir=False))
    return app
