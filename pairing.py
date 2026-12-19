"""Short-lived, owner-authorized extension grants for the local single process."""

import hashlib
import json
import re
import secrets
import time
from datetime import UTC, datetime
from threading import Lock
from time import monotonic
from uuid import UUID, uuid4

from fastapi import HTTPException, Request
from pydantic import BaseModel, Field

from applications import applications, evidence
from screening import Version, available, review, valid


class Code(BaseModel):
    application: UUID


class Secret(BaseModel):
    value: str = Field(min_length=1, max_length=128)


class Control(BaseModel):
    section: str = Field(default="", max_length=50)
    field: str = Field(max_length=60)
    label: str = Field(max_length=500)
    options: list[str] = Field(default_factory=list, max_length=500)
    limit: int = Field(default=12000, ge=1, le=12000)


class Scan(BaseModel):
    work: dict[str, UUID] = Field(default_factory=dict, max_length=40)
    site: str = Field(max_length=300)
    nonce: UUID
    controls: list[Control] = Field(max_length=150)


class Selection(BaseModel):
    preview: UUID
    nonce: UUID
    site: str
    indices: list[int] = Field(min_length=1, max_length=150)


class Screen(BaseModel):
    parent: UUID | None = None
    preview: UUID
    index: int = Field(ge=0)
    text: str = Field(default="", max_length=12000)
    sources: dict[UUID, int] = Field(default_factory=dict, max_length=20)


def normalize(value):
    return " ".join(value.strip(" *✱:").lower().split())


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def suggestions(scan, job, rows):
    fields = {}
    for r in rows.values():
        if r["private"] or r["status"] != "Verified":
            continue
        source = f"{r['kind']} · {r['context']} · v{r['version']}"
        if r["kind"] == "Contact":
            key = normalize(r["context"])
            key = {
                "name": "full name",
                "mobile": "phone",
                "email address": "email",
                "phone number": "phone",
                "location": "current location",
            }.get(key, key)
            if key == "link":
                if re.match(
                    r"https?://(www\.)?linkedin\.com/", r["title"], re.IGNORECASE
                ):
                    key = "linkedin"
                elif re.match(r"https?://github\.com/", r["title"], re.IGNORECASE):
                    key = "github"
            if key in {
                "first name",
                "last name",
                "full name",
                "phone",
                "email",
                "country",
                "city",
                "state",
                "postal code",
                "current location",
                "work mode",
                "github",
                "linkedin",
                "website",
                "portfolio",
            }:
                fields.setdefault(key, []).append((r["title"], source))
        if r["kind"] == "Experience" and r["end"] == "Present":
            for key, attr in [
                ("current employer", "context"),
                ("current title", "title"),
                ("start date", "start"),
            ]:
                if r[attr]:
                    fields.setdefault(key, []).append((r[attr], source))
    result = []
    for field in scan.controls:
        options = fields.get(field.field, []) if field.field != "question" else []
        if field.field in {
            "work.context",
            "work.title",
            "work.start",
            "work.end",
            "work.details",
        }:
            row = rows.get(str(scan.work.get(field.section)))
            if (
                row
                and row["kind"] == "Experience"
                and row["status"] == "Verified"
                and not row["private"]
            ):
                value = row[field.field.split(".")[1]]
                if value:
                    options = [(value, f"{row['context']} · v{row['version']}")]
        if field.field == "question":
            for history in job.get("questions", {}).values():
                answer = history[-1]
                if (
                    answer["approved"]
                    and normalize(answer["question"]) == normalize(field.label)
                    and valid(answer, available(rows))
                ):
                    options.append(
                        (answer["text"], f"Approved answer · v{answer['version']}")
                    )
        distinct = {v: s for v, s in options}
        reason = "Multiple verified values" if distinct else "No verified value"
        value = source = ""
        if len(distinct) == 1:
            value, source = next(iter(distinct.items()))
            reason = ""
            if len(value) > field.limit:
                value, reason = "", "Exceeds field limit"
            elif field.options:
                matches = [o for o in field.options if normalize(o) == normalize(value)]
                if len(matches) != 1:
                    value, reason = "", "No unique matching option"
                else:
                    value = matches[0]
        result.append({"value": value, "source": source, "reason": reason})
    return result


def install_pairing(app, engine, api):
    # Deliberately ephemeral. A server restart drops every code, token and preview.
    grants = {}
    attempts = []
    lock = Lock()
    ext = api + "/extension"

    def cleanup():
        for key in list(grants):
            if grants[key]["expires"] <= monotonic():
                del grants[key]

    def hash_secret(secret):
        return hashlib.sha256(secret.encode()).hexdigest()

    def find(value, stage, origin=None):
        cleanup()
        for grant in grants.values():
            if (
                grant["stage"] == stage
                and secrets.compare_digest(grant["hash"], hash_secret(value))
                and (origin is None or grant.get("origin") == origin)
            ):
                return grant
        raise HTTPException(403, "Pairing unavailable. Check approval or pair again.")

    def authorized(request):
        bearer = request.headers.get("authorization", "")
        if not bearer.startswith("Bearer "):
            raise HTTPException(403, "Pair first.")
        grant = find(bearer[7:], "active", request.headers["origin"])
        grant["expires"] = monotonic() + 1800
        return grant

    def context(db, grant):
        if not db.exec_driver_sql(
            "SELECT 1 FROM sessions WHERE token=? AND expires>?",
            (grant["owner"], time.time()),
        ).first():
            grants.pop(grant["id"], None)
            raise HTTPException(403, "Workspace session expired. Pair again.")
        job = applications(db).get(grant["application"])
        if not job:
            raise HTTPException(404, "Paired application was removed.")
        rows = evidence(db)
        return job, rows, fingerprint([job, rows])

    @app.post(api + "/pairing-codes")
    def create(body: Code, request: Request):
        with lock, engine.connect() as db:
            cleanup()
            job = applications(db).get(str(body.application))
            if not job:
                raise HTTPException(404, "Choose a saved application.")
            code = secrets.token_hex(8)
            key = str(uuid4())
            grants[key] = {
                "id": key,
                "application": str(body.application),
                "stage": "code",
                "label": job["company"] + " · " + job["role"],
                "owner": request.state.token,
                "hash": hash_secret(code),
                "expires": monotonic() + 120,
            }
            return {"code": code, "id": key}

    @app.get(api + "/pairings")
    def pairings():
        with lock:
            cleanup()
            return [
                {k: v for k, v in g.items() if k in ("id", "stage", "origin", "label")}
                for g in grants.values()
            ]

    @app.delete(api + "/pairings/{key}")
    def revoke(key: UUID):
        with lock:
            grants.pop(str(key), None)

    @app.post(api + "/pairings/{key}/approve")
    def approve(key: UUID):
        with lock:
            cleanup()
            grant = grants.get(str(key))
            if not grant or grant["stage"] != "pending":
                raise HTTPException(409, "Request expired.")
            grant["stage"] = "approved"

    @app.post(ext + "/pair")
    def pair(body: Secret, request: Request):
        with lock:
            attempts[:] = [t for t in attempts if monotonic() - t < 60]
            if len(attempts) >= 12:
                raise HTTPException(429, "Wait one minute and retry.")
            attempts.append(monotonic())
            grant = find(body.value, "code")
            handle = secrets.token_urlsafe()
            grant.update(
                stage="pending",
                origin=request.headers["origin"],
                hash=hash_secret(handle),
            )
            return {"handle": handle, "label": grant["label"]}

    @app.post(ext + "/token")
    def exchange(body: Secret, request: Request):
        with lock:
            grant = find(body.value, "approved", request.headers["origin"])
            token = secrets.token_urlsafe()
            grant.update(
                stage="active", hash=hash_secret(token), expires=monotonic() + 1800
            )
            return {"token": token, "label": grant["label"]}

    @app.post(ext + "/disconnect")
    def disconnect(request: Request):
        with lock:
            key = authorized(request)["id"]
            grants.pop(key, None)

    @app.post(ext + "/previews")
    def preview(body: Scan, request: Request):
        with lock, engine.connect() as db:
            grant = authorized(request)
            job, rows, stamp = context(db, grant)
            ident = str(uuid4())
            grant["preview"] = (ident, monotonic() + 120, stamp, body)
            work = []
            if any(c.field.startswith("work.") for c in body.controls):
                work = [
                    {
                        "id": key,
                        "label": f"{r['title']} · {r['context']} ({r['start']} – {r['end']})",
                    }
                    for key, r in available(rows).items()
                    if r["kind"] == "Experience"
                ]
            return {
                "preview": ident,
                "values": suggestions(body, job, rows),
                "work": work,
            }

    def check(grant, key, stamp):
        preview = grant.get("preview")
        if (
            not preview
            or preview[0] != str(key)
            or preview[1] <= monotonic()
            or preview[2] != stamp
        ):
            raise HTTPException(409, "Preview expired or records changed. Scan again.")
        return preview[3]

    @app.post(ext + "/fills")
    def fill(body: Selection, request: Request):
        with lock, engine.connect() as db:
            grant = authorized(request)
            job, rows, stamp = context(db, grant)
            scan = check(grant, body.preview, stamp)
            if (
                scan.site != body.site
                or scan.nonce != body.nonce
                or any(i < 0 or i >= len(scan.controls) for i in body.indices)
            ):
                raise HTTPException(409, "Page changed. Scan again.")
            del grant["preview"]
            values = suggestions(scan, job, rows)
            return {
                str(i): values[i]["value"] for i in body.indices if values[i]["value"]
            }

    @app.post(ext + "/questions")
    @app.post(ext + "/approvals")
    def question(body: Screen, request: Request):
        saving = request.url.path.endswith("/approvals")
        with lock, engine.begin() as db:
            grant = authorized(request)
            if saving:
                db.exec_driver_sql("BEGIN IMMEDIATE")
            job, rows, stamp = context(db, grant)
            scan = check(grant, body.preview, stamp)
            if (
                body.index >= len(scan.controls)
                or scan.controls[body.index].field != "question"
            ):
                raise HTTPException(422, "Choose a screening question.")
            field = scan.controls[body.index]
            eligible = available(rows)
            if saving:
                if (
                    not body.text.strip()
                    or len(field.label.strip()) < 3
                    or (
                        field.options
                        and sum(
                            normalize(v) == normalize(body.text) for v in field.options
                        )
                        != 1
                    )
                    or len(body.text) > field.limit
                    or not valid(body.model_dump(), eligible)
                ):
                    raise HTTPException(422, "Review the text, sources and length.")
                histories = job.setdefault("questions", {})
                key = next(
                    (
                        k
                        for k, h in histories.items()
                        if normalize(h[-1]["question"]) == normalize(field.label)
                    ),
                    str(uuid4()),
                )
                history = histories.setdefault(key, [])
                if body.parent:
                    original = next(
                        (
                            j
                            for j in applications(db).values()
                            if str(body.parent) in j.get("questions", {})
                        ),
                        None,
                    )
                    previous = (
                        original["questions"][str(body.parent)][-1]
                        if original
                        else None
                    )
                    if (
                        not previous
                        or not previous["approved"]
                        or not previous["reusable"]
                        or not valid(previous, eligible)
                        or not set(previous["sources"]).issubset(map(str, body.sources))
                    ):
                        raise HTTPException(
                            409, "Previous answer changed. Review it again."
                        )
                    if original["company"].casefold() != job[
                        "company"
                    ].casefold() and re.search(
                        r"(?<!\w)" + re.escape(original["company"]) + r"(?!\w)",
                        body.text,
                        re.IGNORECASE,
                    ):
                        raise HTTPException(422, "Check the previous employer name.")
                answer = Version(
                    question=field.label,
                    text=body.text,
                    limit=field.limit,
                    approved=True,
                    sources=body.sources,
                    version=len(history) + 1,
                    updated=datetime.now(UTC),
                    parent=body.parent,
                    origin="Previous answer"
                    if body.parent
                    else "Evidence excerpts"
                    if body.sources
                    else "Written by you",
                )
                history.append(answer.model_dump(mode="json"))
                db.exec_driver_sql(
                    "UPDATE applications SET payload=? WHERE id=?",
                    (json.dumps(job), grant["application"]),
                )
                del grant["preview"]
                return {"saved": True}
            jobs = applications(db)
        result = review(field.label, job, jobs, eligible)
        result["linked"] = next(
            (
                h[-1]["sources"]
                for h in job.get("questions", {}).values()
                if normalize(h[-1]["question"]) == normalize(field.label)
                and h[-1]["approved"]
                and valid(h[-1], eligible)
            ),
            {},
        )
        return result

    def end_session(owner):
        with lock:
            for key in list(grants):
                if grants[key]["owner"] == owner:
                    del grants[key]

    return end_session
