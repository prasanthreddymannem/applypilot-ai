"""Multi-user HTTPS deployment. Run one Python process against a persistent volume."""
from collections import OrderedDict
import asyncio
import logging
from contextlib import closing, asynccontextmanager
import sqlite3
import io
import zipfile
import json
from types import SimpleNamespace
import hashlib
import hmac
import os
import re
import secrets
import smtplib
import ssl
import time
from email.message import EmailMessage
from pathlib import Path
from threading import Lock

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from bank import API, create_app, digest


class Address(BaseModel):
    email: str = Field(max_length=254)


class Verification(BaseModel):
    code: str = Field(pattern=r"^[0-9]{6}$")


def mailbox(value):
    address = value.strip().lower()
    if (len(address) > 254 or ".." in address or not re.fullmatch(
            r"[a-z0-9][a-z0-9._+%-]{0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}",
            address) or ".@" in address):
        raise HTTPException(422, "Enter a valid email address.")
    return address


class Gmail:
    cookie = "__Host-applypilot-challenge"

    def __init__(self):
        self.origin = os.getenv("APPLYPILOT_PUBLIC_URL", "").strip().rstrip("/").lower()
        self.sender = os.getenv("APPLYPILOT_GMAIL_USER", "").strip().lower()
        self.password = os.getenv("APPLYPILOT_GMAIL_APP_PASSWORD", "").replace(" ", "").strip()
        if not re.fullmatch(r"https://[a-z0-9][a-z0-9.-]+[a-z0-9](?::[0-9]{1,5})?", self.origin):
            raise RuntimeError("Set APPLYPILOT_PUBLIC_URL to your exact HTTPS origin without a path.")
        if not self.sender or not self.password:
            raise RuntimeError("Set APPLYPILOT_GMAIL_USER and APPLYPILOT_GMAIL_APP_PASSWORD.")
        self.sender = mailbox(self.sender)
        self.secret = secrets.token_bytes(32)
        self.lock = Lock()
        self.sent = []
        self.pending = {}

    def deliver(self, recipient, code):
        mail = EmailMessage()
        mail["Subject"] = "Your ApplyPilot sign-in code"
        mail["From"] = self.sender
        mail["To"] = recipient
        mail.set_content(f"Use {code} to sign in to {self.origin} within five minutes. "
                         "Do not share this code. Ignore this email if you did not request it.")
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=12,
                              context=ssl.create_default_context()) as smtp:
            smtp.login(self.sender, self.password)
            smtp.send_message(mail)

    def signature(self, challenge, code):
        return hmac.digest(self.secret, (challenge + ":" + code).encode(), hashlib.sha256)

    def issue(self, email, client):
        recipient = mailbox(email)
        account = digest(recipient)
        challenge = secrets.token_urlsafe(32)
        with self.lock:
            now = time.monotonic()
            self.sent = [entry for entry in self.sent if now-entry[0] < 3600]
            recent = [t for t, user, _ in self.sent if user == account]
            if (len(recent) >= 6 or (recent and now-recent[-1] < 60)
                    or sum(source == client for _, _, source in self.sent) >= 20
                    or len(self.sent) >= 60):
                raise HTTPException(429, "Email request limit reached. Wait before trying again.")
            self.sent.append((now, account, client))
            self.pending = {k:v for k,v in self.pending.items() if v[0] > now}
        code = f"{secrets.randbelow(1000000):06d}"
        try:
            self.deliver(recipient, code)
        except (OSError, smtplib.SMTPException, ValueError):
            raise HTTPException(503, "Email unavailable. Check Gmail settings and outbound SMTP access.") from None
        with self.lock:
            self.pending[challenge] = (now+300, self.signature(challenge, code), 5, account)
        return challenge

    def consume(self, challenge, code):
        with self.lock:
            entry = self.pending.pop(challenge, None)
            if entry and entry[0] > time.monotonic():
                expires, expected, attempts, account = entry
                if hmac.compare_digest(self.signature(challenge, code), expected):
                    self.pending = {k:v for k,v in self.pending.items() if v[3] != account}
                    return account
                if attempts > 1:
                    self.pending[challenge] = (expires, expected, attempts-1, account)
        raise HTTPException(401, "Invalid or expired code. Use the requesting browser or request a new code.")


class Accounts:
    """Only server-issued sessions can select a database. Never route by client-supplied email."""
    def __init__(self, folder, origin):
        self.root = folder.resolve()
        self.origin = origin
        self.lock = Lock()
        self.apps = OrderedDict()
        self.root.mkdir(parents=True, exist_ok=True)
        self.registry = self.root / "accounts.sqlite3"
        legacy = os.getenv("APPLYPILOT_OWNER_EMAIL", "").strip()
        self.legacy = None
        with closing(sqlite3.connect(self.registry)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS routes (token TEXT PRIMARY KEY, account TEXT NOT NULL, expires INTEGER NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS legacy (id INTEGER PRIMARY KEY CHECK(id=1), account TEXT NOT NULL)")
            binding = db.execute("SELECT account FROM legacy").fetchone()
            old = (self.root / "bank.sqlite3").is_file()
            if binding:
                self.legacy = binding[0]
                if not old or (legacy and digest(mailbox(legacy)) != self.legacy):
                    raise RuntimeError("Existing database or legacy owner mismatch. Check the mounted volume.")
            elif old:
                if not legacy:
                    raise RuntimeError("Existing bank.sqlite3 detected. Back up the volume and set APPLYPILOT_OWNER_EMAIL to its original owner.")
                self.legacy = digest(mailbox(legacy))
                if (self.root / "users" / self.legacy).exists():
                    raise RuntimeError("Legacy owner already has a separate profile. Keep both databases and reconcile manually.")
                db.execute("INSERT INTO legacy VALUES(1,?)", (self.legacy,))

    def application(self, account):
        with self.lock:
            if account in self.apps:
                self.apps.move_to_end(account)
                return self.apps[account]
            if not re.fullmatch("[0-9a-f]{64}", account):
                raise RuntimeError("Invalid account identifier")
            path = self.root if account == self.legacy else self.root / "users" / account
            app = create_app(path, cloud=SimpleNamespace(origin=self.origin, owner=account))
            app.state.extension_route = secrets.token_hex(8)
            self.apps[account] = app
            if len(self.apps) > 8:
                _, old = self.apps.popitem(last=False)
                old.state.engine.dispose()
            return app

    def paired_app(self, route):
        if not re.fullmatch("[0-9a-f]{16}",route):
            return None
        with self.lock:
            return next((app for app in self.apps.values()
                         if secrets.compare_digest(route,app.state.extension_route)),None)

    def login(self, account, response):
        app = self.application(account)
        token = secrets.token_urlsafe(32)
        result = app.state.sign_in(response, token)
        with closing(sqlite3.connect(self.registry)) as db, db:
            db.execute("DELETE FROM routes WHERE expires<=?", (time.time(),))
            db.execute("INSERT INTO routes VALUES(?,?,?)", (digest(token), account, time.time()+28800))
        return result

    def lookup(self, token):
        if not token:
            return None
        with closing(sqlite3.connect(self.registry)) as db:
            row = db.execute("SELECT account FROM routes WHERE token=? AND expires>?",
                             (digest(token), time.time())).fetchone()
        return self.application(row[0]) if row else None

    def remove(self, token):
        with closing(sqlite3.connect(self.registry)) as db, db:
            db.execute("DELETE FROM routes WHERE token=?", (digest(token),))


def browser_archive(root, origin):
    # A host-specific build contains only static extension code and the HTTPS
    # origin. No account identifier, credential, grant, or downloaded content.
    names = ("agent.js","boards.js","detector.js","panel.css","panel.html","panel.js",
             "prepare.js","tasks.js","tools.js","worker.js")
    buffer=io.BytesIO()
    folder=root/"extension"
    manifest=json.loads((folder/"manifest.json").read_text(encoding="utf8"))
    manifest["host_permissions"]=["https://"+origin[8:].split(":")[0]+"/*"
        if entry=="http://127.0.0.1/*" else entry for entry in manifest["host_permissions"]]
    with zipfile.ZipFile(buffer,"w",compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("manifest.json",json.dumps(manifest))
        archive.write(root/"LICENSE","LICENSE")
        for name in names:
            code=(folder/name).read_text(encoding="utf8")
            if name in ("worker.js","panel.js","panel.html"):
                code=code.replace("http://127.0.0.1:8765",origin)
            archive.writestr(name,code)
    return buffer.getvalue()


def scheduled_accounts(accounts, stop):
    """Use separate short-lived engines so idle searches never evict live Chrome pairings."""
    from sqlalchemy import create_engine, event, URL
    from discovery import Search
    paths = (p for p in (accounts.root / "users").glob("*/bank.sqlite3")
             if re.fullmatch("[a-f0-9]{64}", p.parent.name) and not p.parent.is_symlink())
    from itertools import chain
    legacy = [accounts.root / "bank.sqlite3"] if accounts.legacy else []
    for path in chain(legacy, paths):
        if stop.is_set():
            return
        if not path.is_file() or path.is_symlink():
            continue
        try:
            with closing(sqlite3.connect(path.as_uri()+"?mode=ro",uri=True, timeout=1)) as db:
                now = int(time.time())
                if not db.execute("SELECT 1 FROM search_task WHERE due<=? AND lease<=?",(now,now)).fetchone():
                    continue
            engine = create_engine(URL.create("sqlite", database=str(path)))
            @event.listens_for(engine, "connect")
            def configure(db, _):
                db.execute("PRAGMA foreign_keys=ON")
                db.execute("PRAGMA secure_delete=ON")
            try:
                Search(engine, hosted=True).run()
            finally:
                engine.dispose()
        except Exception:
            logging.getLogger(__name__).warning("Skipped unavailable search database. Will retry.")


def create_cloud_app():
    root = Path(__file__).resolve().parent
    load_dotenv(root / ".env", override=False, interpolate=False, encoding="utf-8-sig")
    if not (root / "dist/index.html").is_file():
        raise RuntimeError("Build the web interface first with npm run build.")
    folder = Path(os.getenv("APPLYPILOT_DATA_DIR") or root / "data").resolve()
    if folder.is_relative_to((root / "dist").resolve()):
        raise RuntimeError("Data must be outside the public web directory.")
    gmail = Gmail()
    accounts = Accounts(folder, gmail.origin)
    @asynccontextmanager
    async def schedule(_app):
        stop = asyncio.Event()
        async def loop():
            while not stop.is_set():
                await asyncio.to_thread(scheduled_accounts, accounts, stop)
                try:
                    await asyncio.wait_for(stop.wait(), timeout=60)
                except TimeoutError:
                    pass
        worker = asyncio.create_task(loop())
        try:
            yield
        finally:
            stop.set()
            await worker

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=schedule)
    assets = StaticFiles(directory=root / "dist")

    @app.middleware("http")
    async def protect(request: Request, call_next):
        extension = (request.method=="POST" and request.url.path.startswith(API+"/extension/")
                     and re.fullmatch(r"chrome-extension://[a-p]{32}",request.headers.get("origin","")))
        if (request.headers.get("host") != gmail.origin[8:] or
                (not extension and request.method not in ("GET","HEAD") and request.headers.get("origin") != gmail.origin)):
            return JSONResponse({"detail":"Invalid origin"}, 403)
        result = await call_next(request)
        result.headers["Cache-Control"] = "no-store"
        result.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'; object-src 'none'"
        result.headers["X-Content-Type-Options"] = "nosniff"
        return result

    @app.post(API+"/otp/request")
    def request_code(request: Request, body: Address, response: Response):
        challenge = gmail.issue(body.email, request.client.host if request.client else "")
        response.set_cookie(gmail.cookie, challenge, max_age=300, secure=True,
                            httponly=True, samesite="strict")
        return {"requested": True}

    @app.post(API+"/otp/verify")
    def verify(request: Request, body: Verification, response: Response):
        account = gmail.consume(request.cookies.get(gmail.cookie, ""), body.code)
        response.delete_cookie(gmail.cookie, secure=True, httponly=True, samesite="strict")
        return accounts.login(account, response)

    async def dispatch(scope, receive, send):
        request = Request(scope)
        path = scope["path"]
        if not path.startswith(API):
            return await assets(scope, receive, send)
        if path.startswith(API+"/extension/"):
            # No cookie fallback. The opaque route only selects an in-memory
            # app. That app checks the grant, extension origin and live login.
            paired=accounts.paired_app(request.headers.get("x-applypilot-route",""))
            if paired is None or request.method!="POST":
                return await JSONResponse({"detail":"Pair again with the hosted account."},403)(scope,receive,send)
            return await paired(scope,receive,send)
        token = request.cookies.get("__Host-applypilot", "")
        tenant = await run_in_threadpool(accounts.lookup, token)
        if tenant is None:
            if path == API+"/state" and request.method=="GET":
                result = JSONResponse({"setup":False, "emailLogin":True, "logged":False, "csrf":""})
            else:
                result = JSONResponse({"detail":"Session expired. Sign in again."}, 401)
            return await result(scope, receive, send)
        if request.method=="GET" and path==API+"/browser.zip":
            bundle=await run_in_threadpool(browser_archive,root,gmail.origin)
            result=Response(bundle,media_type="application/zip",headers={
                "Content-Disposition":'attachment; filename="ApplyPilot-Chrome.zip"'})
            return await result(scope,receive,send)
        if request.method=="DELETE" and path==API+"/sessions/current":
            async def logout_send(event):
                if event["type"]=="http.response.start" and event["status"]==200:
                    await run_in_threadpool(accounts.remove, token)
                await send(event)
            return await tenant(scope, receive, logout_send)
        return await tenant(scope, receive, send)

    app.mount("/", dispatch)
    return app


if __name__ == "__main__":
    uvicorn.run(create_cloud_app(), host="0.0.0.0", port=int(os.getenv("PORT", "8000")),
                access_log=False, workers=1)
