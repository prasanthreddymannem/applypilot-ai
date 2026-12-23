from datetime import date, datetime, UTC
from uuid import UUID
from typing import Literal, Annotated
import json

from fastapi import HTTPException, Request
from pydantic import BaseModel, Field, ConfigDict, model_validator
from urllib.parse import urlsplit,parse_qsl
from matching import evaluate, parse
from screening import Version, routes


class Form(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


class Requirement(Form):
    text: str = Field(min_length=1,max_length=2000)
    source: str = Field(max_length=30000)
    category: Literal["Eligibility","Location","Qualification","Experience","Skill","Other"]
    priority: Literal["Required","Preferred","Unclear"]


class Practice(Form):
    fingerprint: str = Field(pattern=r"^[a-f0-9]{64}$")
    results: list[Literal["ready", "repeat"]] = Field(max_length=8)


class Posting(Form):
    posting: str = Field(min_length=1,max_length=30000)


class Job(Posting):
    role: str = Field(min_length=1,max_length=180)
    company: str = Field(min_length=1,max_length=180)
    url: str = Field(default="",max_length=1500,pattern=r"^($|https?://\S+$)")
    requisition: str = Field(default="",max_length=100)
    requirements: list[Requirement] = Field(max_length=150)


class Material(Form):
    kind: Literal["Professional summary","Cover letter","Resume","Referral request","Recruiter message","Follow-up","Reply"]
    text: str = Field(min_length=1,max_length=30000)


class Update(Form):
    document: Material | None = None
    stage: Literal["Discovered","Shortlisted","Saved","Preparing","Needs assistance","Ready for approval","Submission failed","Submission outcome unknown","Assessment received","Applied","Interviewing","Offer","Rejected","Withdrawn","Archived"]
    follow: date | None = None
    note: str = Field(default="",max_length=4000)
    resume: str = Field(default="",max_length=300)
    answers: str = Field(default="",max_length=12000)
    selected: dict[UUID,int] = Field(default_factory=dict)
    submitted: bool = False


class Event(Update):
    at: datetime
    evidence: list[dict]


class Application(Job):
    events: list[Event] = Field(min_length=1)
    questions: dict[UUID, Annotated[list[Version], Field(min_length=1)]] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_history(self):
        for history in self.questions.values():
            if any(row.version != index for index,row in enumerate(history,1)):
                raise ValueError("Answer history has missing or out-of-order versions.")
        return self


def posting_url(value):
    try:
        parts = urlsplit(value)
    except ValueError:
        return value  # Preserve access to older records with invalid URLs.
    params = sorted((name,val) for name,val in parse_qsl(parts.query,keep_blank_values=True)
                    if not name.lower().startswith("utm_") and name.lower() not in {"gh_src","lever-source","gclid"})
    return parts.scheme,parts.netloc.lower(),parts.path.rstrip("/"),params,parts.fragment


def applications(db):
    return {key:json.loads(raw) for key,raw in db.exec_driver_sql("SELECT id,payload FROM applications")}


def application(db, key):
    payload = db.exec_driver_sql(
        "SELECT payload FROM applications WHERE id=?", (str(key),)
    ).scalar_one_or_none()
    return json.loads(payload) if payload is not None else None


def evidence(db):
    rows = db.exec_driver_sql("SELECT id,payload FROM revisions WHERE (id,version) IN "
                              "(SELECT id,max(version) FROM revisions GROUP BY id)")
    return {key:dict(json.loads(raw),id=key) for key,raw in rows}


def install(app,engine,api):
    path = api+"/applications"
    routes(app,engine,path,applications,evidence)

    @app.post(api+"/postings")
    def analyze(body:Posting):
        return parse(body.posting)

    @app.get(path)
    def list_jobs():
        with engine.connect() as db:
            return applications(db)

    @app.post(path)
    def create(body:Job, key:UUID, repeat:bool=False):
        return save_job(engine, body, key, repeat)

    @app.get(path+"/{key}/practice")
    def practice(key:UUID):
        with engine.connect() as db:
            raw = db.exec_driver_sql("SELECT payload FROM practice WHERE job=?", (str(key),)).scalar()
        return json.loads(raw) if raw else {}

    @app.put(path+"/{key}/practice")
    def progress(key:UUID,body:Practice):
        with engine.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            if not application(db,key):
                raise HTTPException(404,"Refresh your job list.")
            if body.results:
                db.exec_driver_sql("INSERT OR REPLACE INTO practice VALUES(?,?)",(str(key),body.model_dump_json()))
            else:
                db.exec_driver_sql("DELETE FROM practice WHERE job=?",(str(key),))
        return body

    @app.get(path+"/{key}/matches")
    def match(key:UUID):
        with engine.connect() as db:
            job = application(db, key)
            if not job:
                raise HTTPException(404,"Application unavailable.")
            rows=evidence(db)
        return evaluate(job["requirements"],list(rows.values()))

    @app.post(path+"/{key}/events")
    def update(key:UUID,body:Update,request:Request):
        with engine.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            job = application(db, key)
            if not job or request.headers.get("if-match")!=str(len(job["events"])):
                raise HTTPException(412,"Application changed. Refresh and review the latest entry.")
            if (body.stage=="Applied" and job["events"][-1]["stage"]!="Applied" or
                body.selected or body.resume or body.answers) and not body.submitted:
                raise HTTPException(422,"Confirm submission to record application materials.")
            rows=evidence(db)
            snapshot=[]
            for ident,version in body.selected.items():
                row=rows.get(str(ident))
                if not row or row["private"] or row["version"]!=version or row["status"]!="Verified":
                    raise HTTPException(409,"Evidence changed. Refresh matches and review your selection.")
                snapshot.append(row)
            event=Event(**body.model_dump(),at=datetime.now(UTC),evidence=snapshot)
            job["events"].append(event.model_dump(mode="json"))
            db.exec_driver_sql("UPDATE applications SET payload=? WHERE id=?",(json.dumps(job),str(key)))
            return job

    @app.delete(path+"/{key}")
    def remove(key:UUID,request:Request):
        with engine.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            job = application(db, key)
            if not job or request.headers.get("if-match")!=str(len(job["events"])):
                raise HTTPException(412,"Refresh before deleting.")
            db.exec_driver_sql("DELETE FROM applications WHERE id=?",(str(key),))


def save_job(engine, body: Job, key: UUID, repeat=False):
    if body.url:
        try:
            parts = urlsplit(body.url)
            if not parts.hostname or parts.port == 0:
                raise ValueError
        except ValueError:
            raise HTTPException(422,"Enter a valid posting URL or leave it empty.")
    with engine.begin() as db:
        db.exec_driver_sql("BEGIN IMMEDIATE")
        return insert_job(db,body,key,repeat)


def insert_job(db,body: Job,key:UUID,repeat=False):
    """Caller owns an immediate write transaction."""
    job=body.model_dump()
    existing=applications(db)
    if str(key) in existing:
        if any(existing[str(key)][k]!=v for k,v in job.items()):
            raise HTTPException(409,"This application ID is already in use.")
        return existing[str(key)]
    for old in existing.values():
        same_company=body.company.casefold()==old["company"].casefold()
        if body.url and old["url"] and posting_url(body.url)==posting_url(old["url"]) and body.requisition.startswith(("lever/","greenhouse/")):
            duplicate = True
        elif body.requisition and old["requisition"]:
            duplicate = same_company and body.requisition == old["requisition"]
        elif body.url and old["url"]:
            duplicate = posting_url(body.url)==posting_url(old["url"])
        else:
            duplicate = same_company and old["posting"]==body.posting and body.role.casefold()==old["role"].casefold()
        if not repeat and duplicate:
            raise HTTPException(409,"Already saved. Create a separate application attempt?")
    job["events"]=[Event(stage="Saved",at=datetime.now(UTC),evidence=[]).model_dump(mode="json")]
    db.exec_driver_sql("INSERT INTO applications VALUES(?,?)",(str(key),json.dumps(job)))
    return job
