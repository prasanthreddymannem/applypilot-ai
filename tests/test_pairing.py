from uuid import uuid4

from test_bank import ENTRY, add, client_for

import pairing


def test_secure_grant(tmp_path, monkeypatch):
    c = client_for(tmp_path)
    key = uuid4()
    c.post(
        f"applications?key={key}",
        json={
            "company": "Example",
            "role": "Engineer",
            "posting": "Example",
            "requirements": [],
        },
    ).raise_for_status()
    record = add(c, dict(ENTRY, kind="Contact", title="Rui", context="First name"))
    c.post(f"evidence/{record}/confirm", headers={"if-match": "1"}).raise_for_status()
    hidden = add(
        c,
        dict(ENTRY, kind="Contact", title="Private", context="Last name", private=True),
    )
    c.post(f"evidence/{hidden}/confirm", headers={"if-match": "1"}).raise_for_status()
    code = c.post("pairing-codes", json={"application": str(key)}).json()
    secret = {"value": code["code"]}
    origin = "chrome-extension://" + "a" * 32
    headers = {"origin": origin}

    def ext(action, body, extra=None):
        return c.post("extension/" + action, headers=extra or headers, json=body)

    assert ext("pair", secret, {"origin": "https://example.org"}).status_code == 403
    handle = ext("pair", secret).json()["handle"]
    assert ext("pair", secret).status_code == 403
    token_request = {"value": handle}
    assert ext("token", token_request).status_code == 403
    c.post("pairings/" + code["id"] + "/approve").raise_for_status()
    grant = ext("token", token_request).json()
    assert ext("token", token_request).status_code == 403
    headers["authorization"] = "Bearer " + grant["token"]
    scan = {
        "site": "https://example.org",
        "nonce": str(uuid4()),
        "controls": [
            {"field": "first name", "label": "First name"},
            {"field": "last name", "label": "Last name"},
        ],
    }
    assert (
        ext(
            "previews", scan, dict(headers, origin="chrome-extension://" + "b" * 32)
        ).status_code
        == 403
    )

    def prepare():
        response = ext("previews", scan).json()
        assert [v["value"] for v in response["values"]] == ["Rui", ""]
        return {
            "preview": response["preview"],
            "nonce": scan["nonce"],
            "site": scan["site"],
            "indices": [0],
        }

    fill = prepare()
    assert ext("fills", dict(fill, nonce=str(uuid4()))).status_code == 409
    assert ext("fills", fill).json() == {"0": "Rui"}
    assert ext("fills", fill).status_code == 409
    fill = prepare()
    clock = pairing.monotonic()
    monkeypatch.setattr(pairing, "monotonic", lambda: clock + 121)
    assert ext("fills", fill).status_code == 409
    fill = prepare()
    c.post(f"evidence/{record}/withdraw", headers={"if-match": "2"}).raise_for_status()
    assert ext("fills", fill).status_code == 409
    c.delete("sessions/current").raise_for_status()
    assert ext("previews", scan).status_code == 403


def test_work_example_scope():
    question = "Describe a technical challenge on a project."
    answer = "I isolated a slow query and measured the change."
    scan = pairing.Scan(site="https://example.test", nonce=uuid4(), controls=[
        pairing.Control(field="question", label=question, required=True)
    ])
    def suggestion(approved, profile=True):
        return pairing.suggestions(scan, {}, {}, profile, approved)[0]
    assert suggestion([(question, answer)])["batchApproved"]
    assert not suggestion([(question, answer)], False)["value"]
    assert not suggestion([(question, answer), (question, "Another response")])["value"]
    assert not suggestion([("Describe another project.", answer)])["value"]
    assert not suggestion([(question, "I discussed my salary.")]).get("batchApproved")
    assert not pairing.routine_answer("Describe the incident and your visa status.",answer)
    assert not pairing.routine_answer("Do you have project experience?",answer)
