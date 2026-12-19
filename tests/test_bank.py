from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from bank import API, ORIGIN, create_app

CREDENTIALS = {"password": "synthetic test password"}
ENTRY = {"kind": "Story", "title": "Recovering checkout",
         "details": "Rolled back a release", "source": "On-call notes"}


def client_for(folder):
    app = create_app(folder)
    client = TestClient(app, base_url=ORIGIN + API + "/", headers={"origin": ORIGIN})
    credentials = dict(CREDENTIALS)
    endpoint = "sessions"
    if app.state.setup:
        credentials["code"] = app.state.setup
        endpoint = "setup"
    result = client.post(endpoint, json=credentials)
    client.headers["x-pilot"] = result.json()["csrf"]
    return client


@pytest.fixture
def client(tmp_path):
    return client_for(tmp_path)


def add(client, body=ENTRY):
    key = str(uuid4())
    for _ in range(2):
        response = client.post("evidence", json=body, headers={"idempotency-key": key})
        assert response.status_code == 200
    return key


def test_versions(client, tmp_path):
    key = add(client)
    path = "evidence/" + key
    assert len(client.get("evidence").json()) == 1
    assert client.post(path+"/confirm", headers={"if-match": "1"}).json()["status"] == "Verified"
    edit = dict(ENTRY, details="Reverted a checkout deployment", private=True)
    assert client.patch(path, headers={"if-match": "1"}, json=edit).status_code == 412
    assert client.patch(path, headers={"if-match": "2"}, json=edit).json()["status"] == "Pending"
    assert client.post(path+"/confirm", headers={"if-match": "3"}).status_code == 200
    assert client.post(path+"/withdraw", headers={"if-match": "4"}).json()["status"] == "Withdrawn"
    client.app.state.engine.dispose()
    reopened = client_for(tmp_path)
    versions = reopened.get(path).json()
    assert len(versions) == 5 and versions[0]["private"]
    assert versions[-1]["details"] == ENTRY["details"]
    assert reopened.delete(path, headers={"if-match": "5"}).status_code == 200
    assert client_for(tmp_path).get(path).status_code == 404


def test_restore(client, tmp_path):
    key = add(client)
    backup = client.post("exports", json=CREDENTIALS).json()
    other = client_for(tmp_path / "second")
    payload = {"archive": backup, "credentials": CREDENTIALS}
    backup["records"][key][0]["version"] = 3
    assert other.post("restores", json=payload).status_code == 422
    assert other.get("evidence").json() == {}
    backup["records"][key][0]["version"] = 1
    assert other.post("restores", json=payload).status_code == 200
    assert other.get("evidence").json() == client.get("evidence").json()
    assert other.post("restores", json=payload).status_code == 409


def test_security_and_validation(client):
    assert client.get("evidence", headers={"host": "example.org"}).status_code == 403
    assert client.post("exports", headers={"origin": "https://example.org"}).status_code == 403
    assert client.post("exports", headers={"x-pilot": ""}).status_code == 403
    for data in [dict(source=" "), dict(status="Verified"), dict(kind="Experience"),
                 dict(start="2025", end="2024"), dict(start="2025-14")]:
        assert client.post("evidence", json=ENTRY | data).status_code == 422
    assert client.delete("sessions/current").status_code == 200
    assert client.get("evidence").status_code == 401
