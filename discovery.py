"""Bounded public reads. Neither candidate data nor search terms go to boards."""

import asyncio
import html
import json
import re
import time
import urllib.request
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, UTC
from threading import Lock
from typing import Literal
from uuid import uuid4

from fastapi import BackgroundTasks, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from applications import Job, applications, evidence, posting_url, insert_job
from matching import parse, preferences, preparation_fit
from planner import NoRedirect

BOARDS = (
    "job-boards.greenhouse.io/stripe",
    "jobs.lever.co/veeva",
    "job-boards.greenhouse.io/databricks",
    "job-boards.greenhouse.io/grafanalabs",
    "job-boards.greenhouse.io/cloudflare",
    "job-boards.greenhouse.io/gitlab",
    "job-boards.greenhouse.io/elastic",
)
LINK = re.compile(
    r"https://(?:(?:job-)?boards\.greenhouse\.io/([\w-]{1,60})/jobs/(\d+)"
    r"|jobs\.(lever\.co|ashbyhq\.com)/([\w-]{1,60})/([a-f0-9-]{36})(?:/apply|/application)?)/?",
    re.ASCII,
)


BOARD = re.compile(
    r"https://(job-boards\.greenhouse\.io|boards\.greenhouse\.io|jobs\.lever\.co|jobs\.ashbyhq\.com)/([a-zA-Z0-9_-]{1,60})/?"
)


def board_source(url):
    match = BOARD.fullmatch(url)
    if not match:
        raise HTTPException(
            422, "Use the public board address, without a posting ID or query string."
        )
    host, name = match.groups()
    return (
        ("job-boards.greenhouse.io" if host == "boards.greenhouse.io" else host)
        + "/"
        + name
    )


class Goal(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    role: str = Field(default="", max_length=80)
    supervise: bool = False
    boards: list[str] = Field(default_factory=list, max_length=5)
    city: str = Field(default="", max_length=80)
    link: str = Field(default="", max_length=240)
    avoid: str = Field(default="", max_length=200)
    junior: bool = False
    mode: Literal["", "remote", "hybrid", "onsite"] = ""
    skill: str = Field(default="", max_length=60)
    exclude: Literal["", "junior", "internship", "management"] = ""
    no_move: bool = False
    recent: bool = False
    minimum: float = Field(default=0, ge=0, le=999)
    repeat: Literal["once", "hourly", "morning"] = "once"
    zone: int = Field(default=0, ge=-840, le=840)


def read(url):
    request = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.build_opener(NoRedirect).open(request, timeout=8) as response:
        raw = response.read(12_000_001)
        if len(raw) > 12_000_000:
            raise ValueError("Board too large")
        return json.loads(raw)


def plain(value):
    text = html.unescape(value or "")
    return html.unescape(
        re.sub(
            r"<[^>]{1,500}>",
            " ",
            re.sub(r"<(?:br|/p|/li|/div)\b[^>]*>", "\n", text, flags=re.I),
        )
    ).strip()


def feed(source, wanted=""):
    host, board = source.split("/")
    if host == "job-boards.greenhouse.io":
        base = f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs"
        jobs = [read(base + "/" + wanted)] if wanted else read(base)["jobs"]
        for row in jobs:
            key = str(row["id"])
            if re.fullmatch(r"[0-9]+", key):
                yield (
                    row["title"],
                    row["location"]["name"],
                    row.get("first_published") or "",
                    key,
                    row,
                )
    elif host == "jobs.lever.co":
        base = f"https://api.lever.co/v0/postings/{board}"
        jobs = (
            [read(base + "/" + wanted + "?mode=json")]
            if wanted
            else read(base + "?mode=json&limit=25&skip=0")
        )
        seen = set()
        for offset in (0, 25, 50, 75):
            if offset:
                jobs = read(base + f"?mode=json&limit=25&skip={offset}")
            before = len(seen)
            for row in jobs:
                if row["id"] in seen:
                    continue
                seen.add(row["id"])
                yield (
                    row["text"],
                    row["categories"].get("location", ""),
                    "",
                    row["id"],
                    row,
                )
            if wanted or len(jobs) < 25 or len(seen) == before:
                break
    elif host == "jobs.ashbyhq.com":
        for row in read("https://api.ashbyhq.com/posting-api/job-board/" + board)[
            "jobs"
        ]:
            if row.get("isListed") is not True:
                continue
            key = row["jobUrl"].rstrip("/").split("/")[-1]
            if row["jobUrl"].rstrip("/") == "https://" + source + "/" + key:
                yield (
                    row["title"],
                    row.get("location", ""),
                    row.get("publishedAt", ""),
                    key,
                    row,
                )


def details(source, item):
    role, city, published, key, row = item
    host, board = source.split("/")
    portal = host.split(".")[1]
    url = "https://" + source + "/" + ("jobs/" if portal == "greenhouse" else "") + key
    if not LINK.fullmatch(url):
        raise ValueError("Unsupported posting")
    if portal == "greenhouse":
        if not row.get("content"):
            row = read(f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs/{key}")
        if str(row["id"]) != key or row["title"] != role:
            raise ValueError("Listing changed")
        body = plain(row["content"])
    elif portal == "lever":
        parts = [row.get("descriptionPlain") or plain(row.get("description"))]
        for group in row.get("lists") or []:
            parts.extend([group["text"], plain(group["content"])])
        parts += [row.get("additionalPlain"), row.get("salaryDescriptionPlain")]
        if row.get("salaryRange"):
            parts.append("Salary range " + json.dumps(row["salaryRange"]))
        body = "\n".join(filter(None, parts))
    else:
        body = row["descriptionPlain"]
    if not body.strip():
        raise ValueError("No description")
    posting = "\n".join(
        filter(
            None,
            [
                "Location: " + city if city else "",
                "Published: " + published if published else "",
                body,
            ],
        )
    )
    if len(posting) > 30000:
        raise ValueError("Review long posting manually")
    return Job(
        company=row.get("company_name") or board,
        role=role,
        posting=posting,
        requisition=f"{portal}/{board}/{key}",
        url=url,
        requirements=parse(posting)["requirements"],
    )


def words(value):
    text = re.sub(r"\b(?:bangalore|blr)\b", "bengaluru", value.casefold())
    text = re.sub(r"\bhyd\b", "hyderabad", text)
    text = re.sub(r"\b(back|front)[ -]end\b", r"\1end", text)
    text = re.sub(r"\bengineering\b", "engineer", text)
    text = re.sub(r"\bon[ -]site\b", "onsite", text)
    return set(re.findall(r"[\w+#]+", text))


def fits(goal, item):
    role, city, published, _, _ = item
    title = words(role)
    if goal.junior and title & set(
        "senior sr lead principal manager staff director".split()
    ):
        return False
    if title & {
        "junior": {"junior", "jr", "graduate", "intern"},
        "internship": {"intern", "internship"},
        "management": {"manager", "director", "head"},
    }.get(goal.exclude, set()):
        return False
    if goal.recent:
        if not published:
            return False
        stamp = datetime.fromisoformat(published)
        if not timedelta() <= datetime.now(UTC) - stamp <= timedelta(days=1):
            return False
    return words(goal.role) <= title and words(goal.city) <= words(city or "")


def next_run(goal):
    if goal.repeat == "hourly":
        return int(time.time()) + 3600
    if goal.repeat == "morning":
        now = datetime.now(UTC) - timedelta(minutes=goal.zone)
        morning = now.replace(hour=8, minute=0, second=0, microsecond=0)
        return int(
            (
                morning + timedelta(days=int(morning <= now), minutes=goal.zone)
            ).timestamp()
        )


class Search:
    def __init__(self, engine, hosted):
        self.engine, self.hosted = engine, hosted
        self.lock = Lock()
        self.last = -30

    @asynccontextmanager
    async def lifespan(self, app):
        stop = asyncio.Event()

        async def loop():
            while not stop.is_set():
                try:
                    await asyncio.to_thread(self.run)
                except Exception:
                    # The persistent lease expires after an interrupted worker.
                    pass
                try:
                    await asyncio.wait_for(stop.wait(), timeout=20)
                except TimeoutError:
                    continue

        async def mail():
            while not stop.is_set():
                try:
                    await asyncio.to_thread(app.state.mail_tick)
                except Exception:
                    import logging

                    logging.getLogger(__name__).warning(
                        "Gmail monitor temporarily unavailable"
                    )
                try:
                    await asyncio.wait_for(stop.wait(), timeout=30)
                except TimeoutError:
                    pass

        mailbox = (
            asyncio.create_task(mail()) if hasattr(app.state, "mail_tick") else None
        )
        worker = asyncio.create_task(loop()) if not self.hosted else None
        try:
            yield
        finally:
            stop.set()
            if worker:
                await worker
            if mailbox:
                await mailbox

    def current(self):
        with self.engine.connect() as db:
            row = db.exec_driver_sql("SELECT * FROM search_task").first()
        return (
            dict(**json.loads(row.payload), revision=row.revision, due=row.due)
            if row
            else {}
        )

    def advance(self, db, data, goal):
        """Choose the next read-only browser handoff without replaying writes."""
        if not goal.supervise:
            return
        jobs = applications(db)
        reviewed = {r[0] for r in db.exec_driver_sql("SELECT job FROM agent_reviews")}
        queued = [
            key
            for key in data.get("queued", [])
            if key in jobs
            and key not in reviewed
            and jobs[key]["events"][-1]["stage"] == "Saved"
            and not any(e["submitted"] for e in jobs[key]["events"])
        ]
        created = []
        for hit in data["results"]:
            if len(queued) >= 3:
                break
            fit = hit["fit"]
            if (
                fit["gaps"]
                or fit["checks"]
                or not fit["matched"]
                or hit["conflicts"]
                or not hit["job"]["requisition"].startswith(("greenhouse/", "lever/"))
            ):
                continue
            key = uuid4()
            try:
                insert_job(db, Job(**hit["job"]), key)
            except HTTPException as exc:
                if exc.status_code == 409:
                    continue
                raise
            queued.append(str(key))
            created.append(str(key))
            hit["savedId"] = str(key)
        data["queued"] = queued
        if created or (queued and not data.get("handoff")):
            data["handoff"] = str(uuid4())
        if queued:
            data["message"] = (
                f"{len(queued)} queued for Chrome review. No forms submitted."
            )
        elif data["results"]:
            data["message"] = (
                "Review the matches first. None met all automatic queue checks."
            )

    def run(self):
        if not self.lock.acquire(False):
            return
        try:
            now = int(time.time())
            with self.engine.begin() as db:
                row = db.exec_driver_sql(
                    "SELECT * FROM search_task WHERE due<=? AND lease<=?", (now, now)
                ).first()
                if not row:
                    return
                if not db.exec_driver_sql(
                    "UPDATE search_task SET lease=? WHERE revision=? AND lease<=? AND due<=?",
                    (now + 240, row.revision, now, now),
                ).rowcount:
                    return
            data = json.loads(row.payload)
            goal = Goal(**data["goal"])
            revision = row.revision

            def progress(message):
                data["message"] = message
                with self.engine.begin() as db:
                    if not db.exec_driver_sql(
                        "UPDATE search_task SET payload=? WHERE revision=? AND lease=?",
                        (json.dumps(data), revision, now + 240),
                    ).rowcount:
                        raise InterruptedError()

            try:
                results, issues, baseline = self.find(goal, progress)
                data.update(
                    results=results,
                    issues=issues,
                    message=f"{len(results)} unsaved matches"
                    if not goal.link
                    else (
                        "Posting ready"
                        if results
                        else "Unavailable, unreadable or already in Jobs"
                    ),
                    checked=now,
                )
            except InterruptedError:
                return
            except Exception:
                data.update(
                    results=[],
                    message="Could not finish this search. Check the source or retry later.",
                    checked=now,
                )
            with self.engine.begin() as db:
                db.exec_driver_sql("BEGIN IMMEDIATE")
                if not db.exec_driver_sql(
                    "SELECT 1 FROM search_task WHERE revision=? AND lease=?",
                    (revision, now + 240),
                ).first():
                    return
                if not data["results"]:
                    data.pop("handoff", None)
                else:
                    if baseline != self.profile_stamp(db):
                        data.pop("handoff", None)
                        data.update(
                            results=[],
                            message="Profile changed during ranking. Run the search again.",
                        )
                    else:
                        self.advance(db, data, goal)
                data["history"] = (
                    data.get("history", []) + [dict(at=now, message=data["message"])]
                )[-10:]
                db.exec_driver_sql(
                    "UPDATE search_task SET payload=?,due=?,lease=0 WHERE revision=?",
                    (json.dumps(data), next_run(goal), revision),
                )
        finally:
            self.lock.release()

    def profile_stamp(self, db):
        return dict(
            db.exec_driver_sql(
                "SELECT id,MAX(version) FROM revisions GROUP BY id"
            ).all()
        )

    def find(self, goal, progress):
        sources, wanted = (
            list(
                dict.fromkeys([board_source(url) for url in goal.boards] + list(BOARDS))
            ),
            "",
        )
        if goal.link:
            gh, number, host, board, key = LINK.fullmatch(goal.link).groups()
            sources = [
                "job-boards.greenhouse.io/" + gh if gh else "jobs." + host + "/" + board
            ]
            wanted = number or key
        with self.engine.connect() as db:
            db.exec_driver_sql("BEGIN")
            baseline = self.profile_stamp(db)
            records = list(evidence(db).values())
            saved = list(applications(db).values())
        seen = {str(posting_url(j["url"])) for j in saved if j["url"]}
        labels = {
            (j["company"].casefold(), j["role"].casefold(), j["posting"]) for j in saved
        }
        pool, issues, ranked = [], [], []
        avoided = {x.strip().casefold() for x in goal.avoid.split(",") if x.strip()}
        from concurrent.futures import ThreadPoolExecutor

        def candidates(source):
            matches = []
            prefix = (
                "https://"
                + source
                + ("/jobs/" if source.startswith("job-boards.") else "/")
            )
            try:
                for item in feed(source, wanted):
                    if wanted and item[3] != wanted:
                        continue
                    if str(posting_url(prefix + item[3])) in seen:
                        continue
                    if fits(goal, item):
                        matches.append(item)
                        if len(matches) == 12:
                            break
            except Exception:
                return matches, True
            return matches, False

        eligible = [
            source
            for source in sources
            if source.split("/")[1].casefold() not in avoided
            and not (goal.recent and source.startswith("jobs.lever.co"))
        ]
        # Bound simultaneous reads. Keep source order for fair, repeatable ranking.
        with ThreadPoolExecutor(max_workers=3) as workers:
            for offset in range(0, len(eligible), 3):
                group = eligible[offset : offset + 3]
                progress("Reading " + ", ".join(group))
                for source, (matches, partial) in zip(
                    group, workers.map(candidates, group)
                ):
                    if partial:
                        issues.append(
                            source
                            + " could not be fully read. Retry later or add a public job link."
                        )
                    if matches:
                        pool.append((source, matches))
        reads = 0
        while reads < 12 and any(group for _, group in pool):
            for source, group in pool:
                if not group or reads >= 12:
                    continue
                item = group.pop(0)
                reads += 1
                progress("Comparing role " + str(reads) + " with verified details")
                try:
                    job = details(source, item)
                    label = (job.company.casefold(), job.role.casefold(), job.posting)
                    url = str(posting_url(job.url))
                    if url in seen or label in labels or label[0] in avoided:
                        continue
                    seen.add(url)
                    labels.add(label)
                    fit = preparation_fit(
                        job.role, [r.model_dump() for r in job.requirements], records
                    )
                    prefs = preferences(job.posting, records)
                    terms = words(job.posting + " " + job.role)
                    if not wanted:
                        if goal.mode and goal.mode not in terms:
                            continue
                        if goal.mode == "remote" and re.search(
                            r"\b(?:no remote|not remote|hybrid|on[ -]?site only|remote (?:is )?not)\b",
                            job.posting,
                            re.I,
                        ):
                            continue
                        if goal.no_move and re.search(
                            r"\b(?:must relocate|relocation (?:is )?required|required to relocate|mandatory relocation)\b",
                            job.posting,
                            re.I,
                        ):
                            continue
                        if not words(goal.skill) <= terms:
                            continue
                    pay = re.search(
                        r"\b(?:salary|ctc|pay|compensation)\s*[:\-]?\s*(?:inr|₹)?\s*(\d{1,3}(?:\.\d+)?)\s*(?:(?:-|–|to)\s*(\d{1,3}(?:\.\d+)?)\s*)?lpa\b",
                        job.posting,
                        re.I,
                    )
                    if pay and pay[2] and float(pay[2]) < float(pay[1]):
                        pay = None
                    if not wanted and (
                        fit["gaps"] or (pay and float(pay[2] or pay[1]) < goal.minimum)
                    ):
                        continue
                    rank = (
                        prefs["conflicts"],
                        -fit["matched"],
                        fit["missing"],
                        -fit["related"],
                        -prefs["preferenceHits"],
                    )
                    ranked.append(
                        (
                            rank,
                            dict(
                                job=job.model_dump(),
                                city=item[1],
                                date=item[2],
                                fit=fit,
                                preferences=prefs["preferences"],
                                conflicts=prefs["conflicts"],
                                pay=pay[0] if pay else "LPA range unknown",
                            ),
                        )
                    )
                except Exception:
                    issues.append("Could not evaluate a listing from " + source)
        return (
            [r for _, r in sorted(ranked, key=lambda p: p[0])][:6],
            list(dict.fromkeys(issues)),
            baseline,
        )

    def install(self, app, api):
        path = api + "/discovery"

        @app.get(path)
        def status():
            return dict(self.current(), hosted=self.hosted)

        @app.post(path)
        def start(goal: Goal, background: BackgroundTasks):
            for url in goal.boards:
                board_source(url)
            if goal.link:
                if not LINK.fullmatch(goal.link) or goal.repeat != "once":
                    raise HTTPException(
                        422, "Use one public Greenhouse, Lever or Ashby posting link."
                    )
            elif not words(goal.role):
                raise HTTPException(422, "Which role should I look for?")
            if self.lock.locked() or time.monotonic() - self.last < 30:
                raise HTTPException(
                    429, "Please wait for the current search or retry after 30 seconds."
                )
            self.last = time.monotonic()
            data = dict(goal=goal.model_dump(), results=[], message="Starting search")
            with self.engine.begin() as db:
                db.exec_driver_sql(
                    "INSERT OR REPLACE INTO search_task(id,revision,payload,due) VALUES(1,?,?,0)",
                    (str(uuid4()), json.dumps(data)),
                )
            background.add_task(self.run)
            return status()

        @app.post(path + "/{action}")
        def control(
            action: Literal["pause", "resume", "cancel"], revision: str, until: int = 0
        ):
            current = self.current()
            if current.get("revision") != revision:
                raise HTTPException(409, "Search changed. Refresh first.")
            if until and not time.time() < until < time.time() + 366 * 86400:
                raise HTTPException(422, "Choose a future date within a year.")
            if action == "resume" and current.get("due") == 0:
                raise HTTPException(409, "Search already queued.")
            with self.engine.begin() as db:
                if action == "cancel":
                    db.exec_driver_sql(
                        "DELETE FROM search_task WHERE revision=?", (revision,)
                    )
                else:
                    current.pop("revision")
                    current.pop("due")
                    current.update(
                        message="Paused" if action == "pause" else "Waiting to resume"
                    )
                    db.exec_driver_sql(
                        "UPDATE search_task SET payload=?,revision=?,due=?,lease=0 WHERE revision=?",
                        (
                            json.dumps(current),
                            str(uuid4()),
                            until or None if action == "pause" else 0,
                            revision,
                        ),
                    )
            return status()
