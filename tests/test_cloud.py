import time
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from bank import API, create_app
from cloud import Gmail


def test_required_configuration(monkeypatch):
    monkeypatch.delenv("APPLYPILOT_PUBLIC_URL", raising=False)
    with pytest.raises(RuntimeError):
        Gmail()


def test_owner_login(monkeypatch, tmp_path):
    origin = "https://example.test"
    email = "owner@example.test"
    monkeypatch.setenv("APPLYPILOT_PUBLIC_URL", origin)
    monkeypatch.setenv("APPLYPILOT_OWNER_EMAIL", email)
    monkeypatch.setenv("APPLYPILOT_GMAIL_USER", email)
    monkeypatch.setenv("APPLYPILOT_GMAIL_APP_PASSWORD", "test-only")
    gmail = Gmail()
    received = []
    monkeypatch.setattr(gmail, "deliver", received.append)
    app = create_app(tmp_path, cloud=gmail)
    def browser():
        return TestClient(app, base_url=origin+API+"/", headers={"Origin":origin})
    c = browser()
    other = browser()
    assert not app.state.setup
    assert c.get("state").json()["emailLogin"]
    assert c.get("evidence").status_code == 401
    assert c.post("setup", json={"password":"synthetic test only"}).status_code == 401
    assert c.post("otp/request", json={"email":email}, headers={"Origin":"https://other.test"}).status_code == 403
    assert c.post("otp/request", json={"email":"other@example.test"}).is_success
    assert not received
    sent = c.post("otp/request", json={"email":email})
    assert sent.is_success and received[0] not in sent.text
    assert c.post("otp/request", json={"email":email}).status_code == 429
    payload = {"code":received[0]}
    assert other.post("otp/verify", json=payload).status_code == 401
    challenge = c.cookies.get(gmail.cookie)
    result = c.post("otp/verify", json=payload)
    assert result.is_success
    assert "Secure" in result.headers["set-cookie"] and "HttpOnly" in result.headers["set-cookie"]
    with pytest.raises(HTTPException) as expired:
        gmail.consume(challenge, received[0])
    assert expired.value.status_code == 401
    assert c.get("evidence").is_success
    assert c.post("exports", json={}).status_code == 403
    c.headers["X-Pilot"] = result.json()["csrf"]
    assert c.post("exports", json={}).is_success
    assert c.post("sessions", json={"password":"synthetic test only"}).status_code == 403
    with app.state.engine.begin() as db:
        db.exec_driver_sql("UPDATE sessions SET expires=?", (time.time()+1000,))
    assert c.post("exports", json={}).status_code == 403
    assert c.delete("sessions/current").is_success
    assert c.get("evidence").status_code == 401
    gmail.sent.clear()
    key = gmail.issue(email)
    wrong = "111111" if received[-1]!="111111" else "222222"
    for code in [wrong]*5 + [received[-1]]:
        with pytest.raises(HTTPException) as denied:
            gmail.consume(key, code)
        assert denied.value.status_code == 401
    gmail.sent.clear()
    key = gmail.issue(email)
    gmail.pending[key] = (time.monotonic()-1, *gmail.pending[key][1:])
    with pytest.raises(HTTPException) as expired:
        gmail.consume(key, received[-1])
    assert expired.value.status_code == 401
