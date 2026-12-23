import discovery
from test_bank import client_for


def test_discovery(tmp_path, monkeypatch):
    client = client_for(tmp_path)
    monkeypatch.setattr(discovery, "BOARDS", ("job-boards.greenhouse.io/example",))
    rows = [
        dict(
            title="Java Developer",
            id=n,
            location={"name": "Bangalore"},
            content="Required skills: Java and SQL. " + salary,
        )
        for n, salary in enumerate(["Salary: 3 LPA", "Competitive benefits."])
    ]
    monkeypatch.setattr(discovery, "read", lambda url: {"jobs": rows})
    goal = dict(role="Java", city="Bengaluru", minimum=6, repeat="morning")
    assert client.post("discovery", json=goal).is_success
    task = client.get("discovery").json()
    assert task["due"] > 0 and len(task["results"]) == 1
    job = task["results"][0]["job"]
    assert job["url"].endswith("/jobs/1")
    key = discovery.uuid4()
    assert client.post(f"applications?key={key}", json=job).is_success
    pause = client.post("discovery/pause?revision=" + task["revision"]).json()
    assert pause["due"] is None
    assert (
        client.post("discovery/resume?revision=" + task["revision"]).status_code == 409
    )
    client = client_for(tmp_path)
    assert client.get("discovery").json()["due"] is None
    assert client.post("discovery", json=goal).is_success
    assert client.get("discovery").json()["results"] == []
    assert (
        client.post("discovery", json={"link": "https://example.org/role"}).status_code
        == 422
    )


def test_supervised_handoff_and_scoped_resume(tmp_path, monkeypatch):
    from test_bank import add, ENTRY
    from onboarding import store_resume
    from base64 import b64decode

    c = client_for(tmp_path)
    store_resume(c.app.state.engine, b"synthetic", "sample.pdf", "pdf")
    resume = c.get("resumes").json()[0]["id"]
    key = add(c, dict(ENTRY, kind="Skill", title="Java", details="Java"))
    c.post("evidence/" + key + "/confirm", headers={"If-Match": "1"}).raise_for_status()
    monkeypatch.setattr(discovery, "BOARDS", ())
    rows = [
        dict(
            title="Java Developer",
            id=123,
            location={"name": "Bangalore"},
            content="Required: Java",
        )
    ]
    monkeypatch.setattr(discovery, "read", lambda url: {"jobs": rows})
    goal = dict(
        role="Java",
        city="Bengaluru",
        boards=["https://boards.greenhouse.io/example"],
        supervise=True,
    )
    assert (
        c.post(
            "discovery", json=dict(goal, boards=["https://example.test/"])
        ).status_code
        == 422
    )
    c.post("discovery", json=goal).raise_for_status()
    task = c.get("discovery").json()
    assert len(task["queued"]) == 1, task
    assert list(c.get("applications").json()) == task["queued"]
    headers = {"origin": "chrome-extension://" + "a" * 32}

    def post(path, body):
        return c.post("extension/" + path, json=body, headers=headers)

    def connect(file):
        code = c.post("pairing-codes", json={"queue": True, "resume": file}).json()
        handle = post("pair", {"value": code["code"]}).json()["handle"]
        c.post("pairings/" + code["id"] + "/approve").raise_for_status()
        headers["authorization"] = (
            "Bearer " + post("token", {"value": handle}).json()["token"]
        )

    connect(None)
    assert post("resume", {}).status_code == 403
    connect(resume)
    assert b64decode(post("resume", {}).json()["data"]) == b"synthetic"
    report = dict(
        panel=str(discovery.uuid4()),
        revision=str(discovery.uuid4()),
        phase="idle",
        paused=False,
        busy=False,
        count=0,
        boards=0,
        goal="",
        message="",
        label="",
        events=[],
    )
    assert post("sync", dict(report, busy=True)).json() == {}
    report["delivery"] = ""
    response = post("sync", report).json()
    assert post("sync", report).json() == response
    report["delivery"] = response["delivery"]
    command = response["command"]
    assert command["action"] == "savedbatch" and command["text"] == task["queued"][0]
    assert post("sync", report).json() == {}
    key = task["queued"][0]
    post("queue/" + key, {}).raise_for_status()
    question = "Describe a project using Java"
    post(
        "previews",
        dict(
            application=key,
            site="https://example.org",
            nonce=str(discovery.uuid4()),
            controls=[dict(field="question", label=question, required=True)],
        ),
    ).raise_for_status()
    assert c.get("agent").json()["jobs"][0]["questions"][0]["label"] == question
    c.delete("resumes/" + resume).raise_for_status()
    assert post("resume", {}).status_code == 409


def test_mail_candidates():
    from inbox import match_subject

    job = dict(
        company="Pine",
        role="Engineer",
        requisition="ABC123",
        events=[dict(stage="Applied")],
    )
    jobs = {
        "a": job,
        "b": dict(job, requisition="ABC124"),
        "c": dict(job, events=[dict(stage="Withdrawn")]),
    }
    assert match_subject("Alpine update", jobs) == []
    assert set(match_subject("Pine interview", jobs)) == {"a", "b"}
    assert match_subject("Pine interview ABC123", jobs) == ["a"]


def test_mail_stage_is_conservative():
    from inbox import update_stage

    job = dict(
        company="Pine",
        role="Engineer",
        requisition="",
        events=[dict(stage="Applied", submitted=True, at="2025-01-01T00:00:00+00:00")],
    )
    for subject in (
        "Pine Interview invitation",
        "Pine Engineer Interview invitation cancelled",
        "Pine Engineer Offer",
    ):
        assert not update_stage(job, subject, 1750000000)
    subject = "Pine Engineer Interview invitation"
    assert update_stage(job, subject, 1750000000)
    assert not update_stage(job, subject, 1750000000)
    assert job["events"][-1]["stage"] == "Interviewing"


def test_scheduled_account_recovery(tmp_path, monkeypatch):
    from cloud import scheduled_accounts
    from types import SimpleNamespace
    from threading import Event
    import sqlite3

    path = tmp_path / "users" / ("a" * 64)
    path.mkdir(parents=True)
    c = client_for(path)
    monkeypatch.setattr(discovery, "BOARDS", ("job-boards.greenhouse.io/example",))
    reads = []

    def board(url):
        reads.append(url)
        return {"jobs": []}

    monkeypatch.setattr(discovery, "read", board)
    c.post("discovery", json={"role": "Java", "repeat": "hourly"}).raise_for_status()
    with sqlite3.connect(path / "bank.sqlite3") as db:
        db.execute("UPDATE search_task SET due=1,lease=1")
    reads.clear()
    for _ in range(2):
        scheduled_accounts(SimpleNamespace(root=tmp_path, legacy=None), Event())
    assert len(reads) == 1
    assert c.get("discovery").json()["due"] > 1
