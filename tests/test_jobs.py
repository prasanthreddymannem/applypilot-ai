from uuid import uuid4

import pytest

from matching import parse, evaluate
from test_bank import client_for, add, ENTRY, CREDENTIALS


def skill(title, **extra):
    return dict(ENTRY, title=title, kind="Skill", status="Verified", private=False,
                context="", outcome="", end="", **{"details": title}) | extra


@pytest.mark.parametrize("line, expected", [
    ("Python", "Matched"), ("Docker", "Matched"), ("Kubernetes", "Related"),
    ("Java", "Missing"), ("C", "Missing"), ("AWS or Azure", "Confirm"),
    ("5+ years of Python", "Confirm"), ("BSc degree or equivalent experience", "Confirm"),
    ("Hybrid in Bengaluru", "Confirm"), ("No visa sponsorship", "Confirm"),
    ("Must be authorized to work in Canada", "Confirm"), ("Terraform", "Missing"),
    ("Production Kubernetes administration", "Confirm"), ("Kafka", "Missing"),
    ("Postgres", "Matched"), ("SQL", "Related"), ("RUST", "Missing"),
    ("Python not required", "Confirm"), ("May require relocation", "Confirm"),
    ("Security clearance required", "Confirm"),
])
def test_postings(line,expected):
    posting = parse("Company: Example\nSenior Backend Engineer\nRequirements:\n"+line+"\nPreferred: React")
    assert posting["role"]=="Senior Backend Engineer"
    assert posting["requirements"][1]["priority"]=="Preferred"
    rows = [skill(t) for t in ("Python","JavaScript","C++","PostgreSQL","Docker")]
    rows += [skill("Kafka",private=True),skill("Rust",status="Pending"),skill("Terraform",status="Withdrawn")]
    match=evaluate(posting["requirements"],rows,semantic=False)["matches"][0]
    assert match["status"]==expected


def test_conflicting_or_outdated():
    req=parse("Required: Python")["requirements"]
    for rows in ([skill("Python",end="2018")],
                 [skill("Python"),skill("Other",details="I have never used Python")]):
        assert evaluate(req,rows)["matches"][0]["status"]=="Confirm"


def test_tracking(tmp_path):
    client=client_for(tmp_path)
    job=str(uuid4())
    key=add(client,dict(ENTRY,kind="Skill",title="Python"))
    client.post(f"evidence/{key}/confirm",headers={"if-match":"1"})
    posting="Role: Platform Engineer\nCompany: Example\nRequired: Python, Docker\nPreferred: Kafka"
    data=client.post("postings",json={"posting":posting}).json()
    data["posting"]=posting
    assert len(data["requirements"])==3
    assert client.post("applications?key="+job,json=data).status_code==200
    assert client.post("applications?key="+str(uuid4()),json=data).status_code==409
    path="applications/"+job
    result=client.get(path+"/matches").json()
    assert result["matches"][0]["status"]=="Matched"
    body={"stage":"Applied","selected":{key:2},"follow":"2027-02-03","answers":"Rollback example"}
    headers={"if-match":"1"}
    assert client.post(path+"/events",json=body,headers=headers).status_code==422
    body["submitted"]=True
    assert client.post(path+"/events",json=body,headers=headers).status_code==200
    assert client.post(path+"/events",json=body,headers=headers).status_code==412
    client.post(f"evidence/{key}/withdraw",headers={"if-match":"2"})
    assert client.get(path+"/matches").json()["matches"][0]["status"]=="Missing"
    assert client.post(path+"/events",json=body,headers={"if-match":"2"}).status_code==409
    backup=client.post("exports",json=CREDENTIALS).json()
    other=client_for(tmp_path/"restored")
    assert other.post("restores",json={"credentials":CREDENTIALS,"archive":backup}).status_code==200
    record=other.get("applications").json()[job]
    assert record["posting"]==posting
    assert record["events"][-1]["evidence"][0]["version"]==2
    assert record["events"][-1]["answers"]=="Rollback example"
    assert record["events"][-1]["follow"]=="2027-02-03"


def test_local_model():
    from pathlib import Path
    if not Path(".venv/mini.onnx").exists():
        pytest.skip("Optional MiniLM assets absent")
    story=skill("Incident",kind="Story",details="I restored checkout after a failed release by rolling back the deployment.")
    result=evaluate(parse("How did you recover from a production outage?")["requirements"],[story])
    assert result["semantic"]
    assert result["matches"][0]["status"]=="Confirm"
    assert result["matches"][0]["evidence"]==[story]
