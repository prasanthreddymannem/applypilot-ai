from test_bank import client_for
from uuid import uuid4
from pairing import Scan, suggestions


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


def test_queue(tmp_path):
    c = client_for(tmp_path)
    post = connect(c, queue=True)
    assert post("queue").json()["jobs"] == []
    body = dict(url="https://jobs.lever.co/test/1", company="Test", role="Analyst",
                posting="Required: SQL", requisition="lever/test/1")
    first = post("capture", body).json()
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
