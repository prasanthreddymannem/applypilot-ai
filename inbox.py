"""Opt-in desktop Gmail monitoring. Credentials live only in the signed-in process."""

from datetime import datetime, UTC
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
from applications import applications, Event

SCOPE = "https://www.googleapis.com/auth/gmail.metadata"


def match_subject(title, jobs):
    """Match local labels only. Never include a job search term in a Gmail request."""
    title = " ".join(title.split()).casefold()

    def contains(value):
        value = " ".join(value.split()).casefold()
        return len(value) >= 3 and re.search(
            r"(?<!\w)" + re.escape(value) + r"(?!\w)", title
        )

    matches = []
    for key, job in jobs.items():
        company = bool(contains(job["company"]))
        role = bool(contains(job["role"]))
        ref = bool(contains(job["requisition"]))
        if (company or role or ref) and job["events"][-1]["stage"] not in (
            "Archived",
            "Withdrawn",
        ):
            matches.append((4 * ref + 2 * company + role, key))
    return [
        key
        for score, key in sorted(matches, reverse=True)
        if score == max(x[0] for x in matches)
    ]


def update_stage(job, subject, received):
    # A mailbox subject is a hint, never proof of submission or an offer.
    history = job["events"]
    last = history[-1]
    if not any(e["submitted"] for e in history) or last["stage"] not in (
        "Applied",
        "Assessment received",
    ):
        return False
    if (
        received <= datetime.fromisoformat(last["at"]).timestamp()
        or received > time.time() + 60
    ):
        return False

    def explicit(text):
        return len(text.strip()) >= 3 and re.search(
            r"(?<!\w)" + re.escape(text.strip()) + r"(?!\w)", subject, re.I
        )

    if not explicit(job["company"]) or not (
        explicit(job["role"]) or explicit(job["requisition"])
    ):
        return False
    if re.search(
        r"\b(cancel\w*|not|no|declin\w*|reject\w*|unsuccessful|closed|reschedul\w*|reminder|withdraw\w*|expired|re|fw|fwd)\b",
        subject,
        re.I,
    ):
        return False
    interview = bool(
        re.search(r"\binterview (invitation|scheduled|confirmed)\b", subject, re.I)
    )
    assessment = bool(
        re.search(r"\b(?:assessment|coding test) (?:invitation|link)\b", subject, re.I)
    )
    if interview == assessment or (assessment and last["stage"] != "Applied"):
        return False
    stage = "Interviewing" if interview else "Assessment received"
    history.append(
        Event(
            stage=stage,
            at=datetime.now(UTC),
            follow=last.get("follow"),
            evidence=[],
            note="Gmail subject match. Verify the sender and details in Gmail.",
        ).model_dump(mode="json")
    )
    return True


def subjects(client_file, jobs, credentials=None, monitor=False):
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
    credentials = credentials or flow.run_local_server(
        host="127.0.0.1",
        port=0,
        timeout_seconds=120,
        authorization_prompt_message=None,
        access_type="offline" if monitor else "online",
        prompt="consent select_account" if monitor else "select_account",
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
                    "fields": "payload/headers,internalDate",
                },
            )
            for header in data.get("payload", {}).get("headers", []):
                title = header.get("value", "")[:300]
                if header["name"].lower() != "subject" or re.search(
                    r"\b(otp|code|password|passcode)\b", title, re.I
                ):
                    continue
                possible = match_subject(title, jobs)
                if possible:
                    result.append(
                        dict(
                            subject=title,
                            jobs=possible,
                            received=int(data.get("internalDate", 0)) / 1000,
                        )
                    )
        return result, credentials


def install(app, engine, api):
    config = Path(os.environ.get("APPLYPILOT_GMAIL_DESKTOP_CLIENT", ""))
    lock = Lock()
    sessions = {}

    def clear(token):
        sessions.pop(token, None)

    app.state.clear_gmail = clear

    def tick():
        for token, watch in list(sessions.items()):
            if watch["next"] > time.monotonic():
                continue
            with engine.connect() as db:
                if not db.exec_driver_sql(
                    "SELECT 1 FROM sessions WHERE token=? AND expires>?",
                    (token, time.time()),
                ).first():
                    clear(token)
                    continue
            try:
                run(None, token, True, True)
            except HTTPException as exc:
                if exc.status_code == 401:
                    clear(token)
                else:
                    watch["error"] = (
                        "Check connection or reconnect Gmail. Retrying in five minutes."
                    )
                    watch["next"] = time.monotonic() + 300

    app.state.mail_tick = tick

    def configured():
        return (
            config.is_absolute()
            and config.is_file()
            and importlib.util.find_spec("google_auth_oauthlib") is not None
        )

    @app.get(api + "/mail")
    def available(request: Request):
        watch = sessions.get(request.state.token)
        return dict(
            enabled=configured(),
            watching=bool(watch),
            error=watch.get("error", "") if watch else "",
            checked=watch.get("checked") if watch else None,
        )

    @app.post(api + "/mail")
    def check_all(request: Request, automatic: bool = False, poll: bool = False):
        return run(None, request.state.token, automatic, poll)

    @app.delete(api + "/mail")
    def disconnect(request: Request):
        sessions.pop(request.state.token, None)
        return {"connected": False}

    @app.post(api + "/mail/{key}")
    def check(key: UUID, request: Request):
        return run(key, request.state.token, False, False)

    def run(key, token, automatic, poll):
        if not configured():
            raise HTTPException(409, "Configure desktop Gmail metadata access first.")
        with engine.connect() as db:
            jobs = applications(db)
            if key:
                jobs = {k: j for k, j in jobs.items() if k == str(key)}
        if not jobs or not lock.acquire(False):
            raise HTTPException(
                409, "Select an existing job and finish any open sign-in first."
            )
        try:
            saved = sessions.get(token) if automatic else None
            if poll and not saved:
                raise HTTPException(409, "Reconnect Gmail to continue checking.")
            result, credentials = subjects(
                config, jobs, saved["credential"] if saved else None, automatic
            )
            with engine.begin() as db:
                db.exec_driver_sql("BEGIN IMMEDIATE")
                current = applications(db)
                if not db.exec_driver_sql(
                    "SELECT 1 FROM sessions WHERE token=? AND expires>?",
                    (token, time.time()),
                ).first() or not set(jobs).issubset(current):
                    raise HTTPException(401, "Session expired. Sign in again.")
                if automatic and not key:
                    if saved and sessions.get(token) is not saved:
                        raise HTTPException(409, "Gmail disconnected.")
                    sessions[token] = dict(
                        credential=credentials,
                        checked=time.time(),
                        next=time.monotonic() + 300,
                    )
                    for hit in result:
                        if (
                            len(hit["jobs"]) != 1
                            or match_subject(hit["subject"], current) != hit["jobs"]
                        ):
                            continue
                        ident = hit["jobs"][0]
                        job = current[ident]
                        if jobs[ident] != job:
                            continue
                        if update_stage(job, hit["subject"], hit["received"]):
                            db.exec_driver_sql(
                                "UPDATE applications SET payload=? WHERE id=?",
                                (json.dumps(job), ident),
                            )
                            hit["updated"] = job["events"][-1]["stage"]
            return [r["subject"] for r in result] if key else result
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(
                502,
                "No inbox access. Check Google consent, the desktop client and Gmail API, or paste an excerpt.",
            ) from None
        finally:
            lock.release()
