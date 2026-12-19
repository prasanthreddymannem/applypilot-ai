import hashlib
import hmac
import json
import secrets
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal
from uuid import UUID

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
passwords = PasswordHasher()


class Entry(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Literal["Skill", "Experience", "Project", "Achievement", "Story"]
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


class Revision(Entry):
    version: int = Field(ge=1)
    status: Literal["Pending", "Verified", "Withdrawn"]
    changed: AwareDatetime

    def content(self):
        return self.model_dump(include=set(Entry.model_fields))


class Archive(BaseModel):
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
    version = conn.exec_driver_sql("PRAGMA user_version").scalar()
    if version == 0:
        conn.exec_driver_sql("CREATE TABLE owner (id INTEGER PRIMARY KEY CHECK(id=1), hash TEXT NOT NULL)")
        conn.exec_driver_sql("CREATE TABLE sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL)")
        conn.exec_driver_sql("""CREATE TABLE revisions (
            id TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL,
            PRIMARY KEY(id, version))""")
        conn.exec_driver_sql("PRAGMA user_version=1")
    elif version != 1:
        raise RuntimeError("Unsupported database version")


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
        if request.headers.get("host") != ORIGIN.split("//")[1] or (
            write and request.headers.get("origin") != ORIGIN
        ):
            return JSONResponse({"detail": "Invalid origin"}, 403)
        path = request.url.path
        if path.startswith(API):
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
                data = body.model_dump()
                status = "Pending"
            else:
                confirm = request.url.path.endswith("/confirm")
                if confirm == (old.status == "Verified"):
                    raise HTTPException(409, "Invalid verification change.")
                status = "Verified" if confirm else "Withdrawn"
            row = Revision(**data, version=old.version+1, changed=datetime.now(UTC), status=status)
            save(db, key, row)
            return row

    @app.post(API+"/exports")
    def export(body: Credentials):
        with engine.connect() as db:
            authenticate(db, body.password)
            records = {}
            for key, payload in db.exec_driver_sql("SELECT id,payload FROM revisions ORDER BY version"):
                records.setdefault(key, []).append(json.loads(payload))
            return {"schema_version": 1, "records": records}

    @app.post(API+"/restores")
    def restore(credentials: Credentials, archive: Archive):
        with engine.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            authenticate(db, credentials.password)
            if db.exec_driver_sql("SELECT 1 FROM revisions LIMIT 1").first():
                raise HTTPException(409, "Restore requires an empty bank.")
            for key, rows in archive.records.items():
                for row in rows:
                    save(db, key, row)
        return {"count": len(archive.records)}

    app.mount("/", StaticFiles(directory=Path(__file__).parent / "dist", html=True, check_dir=False))
    return app
