from test_bank import client_for
from uuid import uuid4
from pairing import Scan, suggestions


def test_form_reasoning_privacy_and_preferences():
    from pairing import field_tags, diagram, Layout
    from matching import preferences
    assert field_tags("primary phone 555 secret @ example.org") == ["primary", "phone"]
    item = Layout(index=0, kind="text", accessible=True, required=True, box=(10, 10, 90, 20), dark=False)
    assert diagram([item])[1:4] == b"PNG"
    notice = dict(kind="Contact", title="30 days", context="notice period", private=False, status="Verified")
    assert preferences("Join within 14 days", [notice])["conflicts"] == 1
    assert preferences("Join within 45 days", [notice])["preferenceHits"] == 1
    assert not preferences("Join within 14 days", [dict(notice, private=True)])["conflicts"]


def test_only_unambiguous_reusable_question_with_profile_consent():
    question = "Describe a debugging challenge"
    scan = Scan(site="https://example.org", nonce=uuid4(),
                controls=[dict(field="question", label=question)])
    memory = [(question, "I reviewed the logs.")]
    assert not suggestions(scan, {}, {}, False, memory)[0]["value"]
    assert suggestions(scan, {}, {}, True, memory)[0]["value"] == memory[0][1]
    assert not suggestions(scan, {}, {}, True, memory + [(question, "Another answer")])[0]["value"]


def test_two_current_roles_require_selection():
    rows = {str(uuid4()): dict(kind="Experience", title=title, context=company,
                               start="2022", end="Present", status="Verified",
                               version=1, private=False)
            for title, company in [("Engineer", "Sample"), ("Analyst", "Example")]}
    scan = Scan(site="https://example.org", nonce=uuid4(),
                controls=[dict(field=name, label=name)
                          for name in ("current employer", "current title")])
    results = suggestions(scan, {}, rows)
    assert [r["value"] for r in results] == ["", ""]
    assert all(r["reason"] == "Multiple verified values" for r in results)


def connect(client, **scope):
    receipt = client.post("pairing-codes", json=scope).json()
    headers = {"origin": "chrome-extension://" + "b" * 32}

    def post(path, data=None):
        return client.post("extension/" + path, json=data or {}, headers=headers)

    handle = post("pair", {"value": receipt["code"]}).json()["handle"]
    client.post("pairings/" + receipt["id"] + "/approve").raise_for_status()
    key = post("token", {"value": handle}).json()["token"]
    headers["authorization"] = "Bearer " + key
    return post


def test_profile_survives_logout_and_new_app(tmp_path):
    c = client_for(tmp_path)
    post = connect(c, queue=True, profile=True)
    post("profile/save", dict(field="postal code", value="110001",
                              version=0, confirmed=True)).raise_for_status()
    records = post("profile").json()["contacts"]
    c.delete("sessions/current")
    assert post("profile").status_code == 403
    restored = client_for(tmp_path)
    assert connect(restored, queue=True, profile=True)("profile").json()["contacts"] == records
    field = Scan(site="https://example.org", nonce=uuid4(),
                 controls=[dict(field="postal code", label="Zip code")])
    assert suggestions(field, {}, restored.get("evidence").json(), True)[0]["value"] == "110001"


def test_queue(tmp_path):
    c = client_for(tmp_path)
    post = connect(c, queue=True)
    assert post("queue").json()["jobs"] == []
    body = dict(url="https://jobs.lever.co/test/1", company="Test", role="Analyst",
                posting="Required: SQL", requisition="lever/test/1")
    assessment = post("assess", body).json()
    assert assessment["missing"] == 1 and assessment["matched"] == 0
    assert post("queue").json()["jobs"] == []
    first = post("capture", body).json()
    assert connect(c, application=first["id"])("assess", body).status_code == 403
    assert post("capture", body).status_code == 409
    assert post("capture", dict(body, url=body["url"]+"2", requisition="lever/test/12")).is_success
    assert post("queue/"+first["id"]).json()["fit"][0]["status"] == "Missing"
    assert connect(c, application=first["id"])("queue").status_code == 403
    def step(action, revision, confirmed=False):
        return post("progress", dict(application=first["id"], revision=revision,
                                     action=action, confirmed=confirmed))
    assert step("confirm", 1, True).status_code == 409
    assert step("pause", 1).json()["state"] == "Paused"
    assert step("resume", 2).is_success
    assert step("review", 3).status_code == 422
    assert step("review", 3, True).json()["state"] == "Awaiting receipt"
    assert step("confirm", 4).status_code == 422
    assert step("confirm", 4, True).json()["state"] == "Applied"
    assert step("confirm", 4, True).status_code == 409
    assert step("review", 5, True).status_code == 409
    c.delete("sessions/current")
    assert post("queue").status_code == 403
    restored = connect(client_for(tmp_path), queue=True)("queue").json()["jobs"]
    assert sorted(j["state"] for j in restored) == ["Applied", "Saved"]


def test_scoped_profile_revisions(tmp_path):
    from test_bank import add, ENTRY
    c = client_for(tmp_path)
    private = add(c, dict(ENTRY, kind="Contact", title="Secret", context="City", private=True))
    c.post(f"evidence/{private}/confirm", headers={"if-match":"1"}).raise_for_status()
    ordinary = connect(c, queue=True)
    edit = dict(field="notice period", value="30 days", version=0, confirmed=True)
    assert ordinary("profile").status_code == 403
    assert ordinary("profile/save", edit).status_code == 403
    post = connect(c, queue=True, profile=True)
    assert "Secret" not in post("profile").text
    assert post("profile/save", dict(edit, field="city")).status_code == 409
    assert post("profile/save", dict(edit, confirmed=False)).status_code == 422
    assert post("profile/save", dict(edit, field="email")).status_code == 422
    post("profile/save", edit).raise_for_status()
    record, = post("profile").json()["contacts"]
    assert post("profile/save", edit).status_code == 409
    change = dict(record, value="60 days", confirmed=True)
    post("profile/save", change).raise_for_status()
    assert post("profile/save", change).status_code == 409
    current, = post("profile").json()["contacts"]
    assert current["version"] == 4 and current["id"] == record["id"]
    rows = c.get("evidence").json()
    assert len(rows) == 2
    assert rows[current["id"]]["title"]=="60 days"
    field = Scan(site="https://example.org", nonce=uuid4(),
                 controls=[dict(field="notice period", label="Notice period")])
    assert not suggestions(field, {}, rows)[0]["value"]
    assert suggestions(field, {}, rows, True)[0]["value"] == "60 days"
    education = dict(edit, field="Education", value="B.Tech", context="Sample College",
                     start="2018", end="2022")
    assert post("profile/save", dict(education,end="2017")).status_code==422
    post("profile/save",education).raise_for_status()
    assert post("profile/save",dict(education,details="New details")).status_code==409
    work = dict(edit,field="Experience",value="Engineer",context="Sample",
                start="2022",end="Present")
    post("profile/save", work).raise_for_status()
    post("profile/save", dict(edit,field="Skill",value="Python")).raise_for_status()
    assert len(post("profile").json()["career"])==3
    c.delete("sessions/current")
    assert post("profile").status_code == 403


def test_agent_commands_scoped_once_and_never_replayed(tmp_path):
    client = client_for(tmp_path)
    queue = connect(client, queue=True)
    job = queue("capture", dict(url="https://jobs.lever.co/sample/1", company="Sample",
                                role="Developer", posting="Required: Java")).json()
    basic = connect(client, application=job["id"])
    report = dict(panel=str(uuid4()), revision=str(uuid4()), phase="idle",
                  paused=False, busy=False, count=0, boards=1, goal="", label="", message="", events=[], candidates=0, reviews=[])
    assert basic("sync", report).status_code == 403
    assert queue("sync", report).json() == {}
    assert client.get("agent").json()["panel"] == report
    other = client_for(tmp_path)
    assert other.get("agent").json()["panel"] is None
    cmd = dict(action="search", text="Java jobs in Hyd", revision=report["revision"])
    assert other.post("agent", json=cmd).status_code == 409
    assert client.post("agent", json=dict(cmd, action="submit")).status_code == 422
    assert client.post("agent", json=dict(cmd, action="open")).status_code == 422
    assert client.post("agent", json=cmd).is_success
    assert client.post("agent", json=cmd).status_code == 409
    assert queue("sync", dict(report,panel=str(uuid4()))).json() == {"standby": True}
    assert queue("sync", report).json() == {"command":cmd}
    assert queue("sync", report).json() == {}
    assert client.post("agent",json=cmd).is_success
    report["revision"]=str(uuid4())
    assert queue("sync",report).json()=={}
    assert client.get("agent").json()["feedback"]
    client.delete("sessions/current")
    assert queue("sync",report).status_code==403
    assert client.get("agent").status_code==401
