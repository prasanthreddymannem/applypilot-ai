"""Single-owner HTTPS deployment. Run one Python process against a persistent volume."""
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
from fastapi import HTTPException, Request, Response
from pydantic import BaseModel, Field

from bank import API, create_app


class Address(BaseModel):
    email: str = Field(max_length=254)


class Verification(BaseModel):
    code: str = Field(pattern=r"^[0-9]{6}$")


class Gmail:
    cookie = "__Host-applypilot-challenge"

    def __init__(self):
        self.origin = os.getenv("APPLYPILOT_PUBLIC_URL", "").strip().rstrip("/").lower()
        self.owner = os.getenv("APPLYPILOT_OWNER_EMAIL", "").strip().lower()
        self.sender = os.getenv("APPLYPILOT_GMAIL_USER", self.owner).strip().lower()
        self.password = os.getenv("APPLYPILOT_GMAIL_APP_PASSWORD", "").replace(" ", "").strip()
        if not re.fullmatch(r"https://[a-z0-9][a-z0-9.-]+[a-z0-9](?::[0-9]{1,5})?", self.origin):
            raise RuntimeError("Set APPLYPILOT_PUBLIC_URL to your exact HTTPS origin without a path.")
        if not all(re.fullmatch(r"[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}", v)
                   for v in (self.owner, self.sender)) or not self.password:
            raise RuntimeError("Configure the owner email and Gmail app password in the server environment.")
        self.secret = secrets.token_bytes(32)
        self.lock = Lock()
        self.sent = []
        self.pending = {}

    def deliver(self, code):
        mail = EmailMessage()
        mail["Subject"] = "Your ApplyPilot sign-in code"
        mail["From"] = self.sender
        mail["To"] = self.owner
        mail.set_content(f"Use {code} to sign in to {self.origin} within five minutes. "
                         "Do not share this code. Ignore this email if you did not request it.")
        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=12,
                              context=ssl.create_default_context()) as smtp:
            smtp.login(self.sender, self.password)
            smtp.send_message(mail)

    def signature(self, challenge, code):
        return hmac.digest(self.secret, (challenge + ":" + code).encode(), hashlib.sha256)

    def issue(self, email):
        challenge = secrets.token_urlsafe(32)
        if not hmac.compare_digest(email.strip().lower().encode(), self.owner.encode()):
            return challenge
        with self.lock:
            now = time.monotonic()
            self.sent = [t for t in self.sent if now-t < 3600]
            if len(self.sent) >= 6 or (self.sent and now-self.sent[-1] < 60):
                raise HTTPException(429, "Wait one minute between requests. Up to six emails per hour.")
            self.sent.append(now)
            self.pending = {k:v for k,v in self.pending.items() if v[0] > now}
        code = f"{secrets.randbelow(1000000):06d}"
        try:
            self.deliver(code)
        except (OSError, smtplib.SMTPException, ValueError):
            raise HTTPException(503, "Email unavailable. Check Gmail settings and outbound SMTP access.") from None
        with self.lock:
            self.pending[challenge] = (now+300, self.signature(challenge, code), 5)
        return challenge

    def consume(self, challenge, code):
        with self.lock:
            entry = self.pending.pop(challenge, None)
            if entry and entry[0] > time.monotonic():
                expires, expected, attempts = entry
                if hmac.compare_digest(self.signature(challenge, code), expected):
                    self.pending.clear()
                    return
                if attempts > 1:
                    self.pending[challenge] = (expires, expected, attempts-1)
        raise HTTPException(401, "Invalid or expired code. Use the requesting browser or request a new code.")

    def install(self, app, sign_in):
        @app.post(API+"/otp/request")
        def request_code(body: Address, response: Response):
            challenge = self.issue(body.email)
            response.set_cookie(self.cookie, challenge, max_age=300, secure=True,
                                httponly=True, samesite="strict")
            return {"requested": True}

        @app.post(API+"/otp/verify")
        def verify(request: Request, body: Verification, response: Response):
            self.consume(request.cookies.get(self.cookie, ""), body.code)
            response.delete_cookie(self.cookie, secure=True, httponly=True, samesite="strict")
            return sign_in(response)


def create_cloud_app():
    root = Path(__file__).resolve().parent
    if not (root / "dist/index.html").is_file():
        raise RuntimeError("Build the web interface first with npm run build.")
    folder = Path(os.getenv("APPLYPILOT_DATA_DIR") or root / "data")
    return create_app(folder, cloud=Gmail())


if __name__ == "__main__":
    uvicorn.run(create_cloud_app(), host="0.0.0.0", port=int(os.getenv("PORT", "8000")),
                access_log=False, workers=1)
