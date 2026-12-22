"""User-initiated desktop Gmail metadata access. No mailbox or token cache."""

import importlib.util
import json
import logging
import os
import re
import time
from pathlib import Path
from threading import Lock
from uuid import UUID

from fastapi import HTTPException, Request
from applications import application

SCOPE = "https://www.googleapis.com/auth/gmail.metadata"


def subjects(client_file, job):
    from google_auth_oauthlib.flow import InstalledAppFlow

    # The OAuth helper can log loopback callback query strings at INFO.
    logging.getLogger("google_auth_oauthlib.flow").setLevel(logging.WARNING)

    config = json.loads(client_file.read_text(encoding="utf-8"))["installed"]
    # Only the credentials come from disk. Pin every remote destination.
    desktop = dict(
        client_id=config["client_id"],
        client_secret=config["client_secret"],
        auth_uri="https://accounts.google.com/o/oauth2/auth",
        token_uri="https://oauth2.googleapis.com/token",
    )
    flow = InstalledAppFlow.from_client_config(
        {"installed": desktop}, scopes=[SCOPE], autogenerate_code_verifier=True
    )
    credentials = flow.run_local_server(
        host="127.0.0.1",
        port=0,
        timeout_seconds=120,
        authorization_prompt_message=None,
        access_type="online",
        prompt="select_account",
        success_message="Return to ApplyPilot to review matching subjects.",
    )
    from google.auth.transport.requests import AuthorizedSession

    root = "https://gmail.googleapis.com/gmail/v1/users/me/messages"
    with AuthorizedSession(credentials) as client:

        def fetch(url, params):
            response = client.get(url, params=params, timeout=8, allow_redirects=False)
            if response.status_code != 200:
                raise ValueError("Metadata request failed")
            return response.json()

        items = fetch(
            root, {"labelIds": "INBOX", "maxResults": 15, "fields": "messages/id"}
        )
        result = []
        deadline = time.monotonic() + 35
        for item in items.get("messages", [])[:15]:
            if time.monotonic() > deadline:
                break
            if not re.fullmatch("[a-zA-Z0-9_-]+", item["id"]):
                continue
            data = fetch(
                root + "/" + item["id"],
                {
                    "format": "metadata",
                    "metadataHeaders": "Subject",
                    "fields": "payload/headers",
                },
            )
            for header in data.get("payload", {}).get("headers", []):
                title = header.get("value", "")[:300]
                if header["name"].lower() != "subject" or re.search(
                    r"\b(otp|code|password|passcode)\b", title, re.I
                ):
                    continue
                if any(
                    len(field) >= 3 and field.casefold() in title.casefold()
                    for field in (job["company"], job["role"], job["requisition"])
                ):
                    result.append(title)
        return result


def install(app, engine, api):
    config = Path(os.environ.get("APPLYPILOT_GMAIL_DESKTOP_CLIENT", ""))
    lock = Lock()

    @app.get(api + "/mail")
    def available():
        return {
            "enabled": config.is_absolute()
            and config.is_file()
            and importlib.util.find_spec("google_auth_oauthlib") is not None
        }

    @app.post(api + "/mail/{key}")
    def check(key: UUID, request: Request):
        if not available()["enabled"]:
            raise HTTPException(409, "Configure desktop Gmail metadata access first.")
        with engine.connect() as db:
            job = application(db, key)
        if not job or not lock.acquire(False):
            raise HTTPException(
                409, "Select an existing job and finish any open sign-in first."
            )
        try:
            result = subjects(config, job)
            with engine.connect() as db:
                if not db.exec_driver_sql(
                    "SELECT 1 FROM sessions WHERE token=? AND expires>?",
                    (request.state.token, time.time()),
                ).first() or not application(db, key):
                    raise HTTPException(401, "Session expired. Sign in again.")
            return result
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(
                502,
                "No inbox access. Check Google consent, the desktop client and Gmail API, or paste an excerpt.",
            ) from None
        finally:
            lock.release()
