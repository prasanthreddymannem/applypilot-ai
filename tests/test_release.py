"""Additional release checks using an isolated workspace per test."""

from uuid import uuid4
from copy import deepcopy

import pytest
from fastapi.testclient import TestClient
from bank import API, ORIGIN, create_app
from test_bank import ENTRY, CREDENTIALS, add, client_for
from matching import evaluate, parse


def test_mixed_vocabulary_list():
    clauses = parse("Required: WCAG, JavaScript")["requirements"]
    assert [r["text"] for r in clauses] == ["WCAG", "JavaScript"]
    rows = [dict(ENTRY, title=name, kind="Skill", status="Verified", private=False,
                 context="", end="", outcome="") for name in ("WCAG", "JavaScript")]
    assert [m["status"] for m in evaluate(clauses, rows, semantic=False)["matches"]] == ["Matched", "Matched"]
    for phrase in ("WCAG or JavaScript", "Python and 3 years of SQL"):
        assert len(parse("Required: "+phrase)["requirements"]) == 1


def test_unauthenticated_and_revoked(tmp_path):
    c = client_for(tmp_path)
    anonymous = TestClient(
        c.app, base_url=ORIGIN + API + "/", headers={"origin": ORIGIN}
    )
    for client in [anonymous, c]:
        if client is c:
            old = c.cookies["pilot"]
            c.delete("sessions/current").raise_for_status()
            c.cookies.set("pilot", old)
        for path in ["applications", "evidence", "pairings", "imports/status"]:
            assert client.get(path).status_code == 401
        for path in [
            "imports/commit",
            "exports",
            "restores",
            "pairing-codes",
            "postings",
        ]:
            assert client.post(path, json={}).status_code == 401


def test_password_whitespace(tmp_path):
    c = TestClient(
        create_app(tmp_path), base_url=ORIGIN + API + "/", headers={"origin": ORIGIN}
    )
    assert (
        c.post(
            "setup", json={"code": c.app.state.setup, "password": " " * 12}
        ).status_code
        == 422
    )


def test_repeat_manual(tmp_path):
    c = client_for(tmp_path)
    add(c, ENTRY)
    result = c.post(
        "evidence",
        headers={"Idempotency-Key": str(uuid4())},
        json=dict(ENTRY, title=" RECOVERING    CHECKOUT "),
    )
    assert result.status_code == 409
    assert len(c.get("evidence").json()) == 1


def test_job_url_identity(tmp_path):
    c = client_for(tmp_path)
    job = dict(
        company="Vendor", role="Tester", posting="Regression testing", requirements=[]
    )
    for code in ("01", "02"):
        data = dict(job, requisition=code, url="https://example.org/apply?job=" + code)
        assert c.post(f"applications?key={uuid4()}", json=data).status_code == 200
    assert (
        c.post(
            f"applications?key={uuid4()}",
            json=dict(data, url=data["url"] + "&utm_source=board"),
        ).status_code
        == 409
    )
    other = dict(job, url="https://example.org/open?id=one")
    assert c.post(f"applications?key={uuid4()}", json=other).status_code == 200
    assert (
        c.post(
            f"applications?key={uuid4()}",
            json=dict(other, url=other["url"] + "&utm_source=site"),
        ).status_code
        == 409
    )
    assert (
        c.post(
            f"applications?key={uuid4()}",
            json=dict(other, url="https://example.org/open?id=two"),
        ).status_code
        == 200
    )


def test_invalid_posting_url(tmp_path):
    c = client_for(tmp_path)
    job = dict(
        company="Vendor", role="Tester", posting="Regression testing", requirements=[]
    )
    for invalid in ("https://[", "https:///missing-host", "https://example.org:bad"):
        assert (
            c.post(
                f"applications?key={uuid4()}", json=dict(job, url=invalid)
            ).status_code
            == 422
        )


def test_backup_rejects_broken_answer_sequence(tmp_path):
    c = client_for(tmp_path)
    key = str(uuid4())
    c.post(
        "applications?key=" + key,
        json=dict(
            role="Engineer", company="Imaginary", posting="Hiring", requirements=[]
        ),
    ).raise_for_status()
    answer = str(uuid4())
    path = f"applications/{key}/questions/{answer}"
    c.put(
        path,
        headers={"if-match": "0"},
        json=dict(
            question="Why apply?",
            text="Interested in the work",
            origin="Written by you",
        ),
    ).raise_for_status()
    archive = c.post("exports", json=CREDENTIALS).json()
    invalid = deepcopy(archive)
    invalid["jobs"][key]["questions"][answer][0]["version"] = 88
    other = client_for(tmp_path / "other")
    assert (
        other.post(
            "restores", json=dict(archive=invalid, credentials=CREDENTIALS)
        ).status_code
        == 422
    )
    assert other.get("applications").json() == {}
    other.post(
        "restores", json=dict(archive=archive, credentials=CREDENTIALS)
    ).raise_for_status()
    assert other.get(path.rsplit("/", 1)[0]).json()[answer]["version"] == 1


@pytest.mark.parametrize("bad", [" ", "\t", "\n"])
def test_empty_text(tmp_path, bad):
    c = client_for(tmp_path)
    assert c.post("postings", json={"posting": bad}).status_code == 422
    assert (
        c.post(
            "evidence",
            headers={"Idempotency-Key": str(uuid4())},
            json=dict(ENTRY, title=bad),
        ).status_code
        == 422
    )
