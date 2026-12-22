import time
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from bank import API, create_app
from cloud import Gmail, create_cloud_app


def test_cloud_env_file(tmp_path, monkeypatch):
    import cloud
    (tmp_path / "dist").mkdir()
    (tmp_path / "dist/index.html").touch()
    monkeypatch.setattr(cloud, "__file__", str(tmp_path / "cloud.py"))
    for name in ("APPLYPILOT_OWNER_EMAIL", "APPLYPILOT_GMAIL_APP_PASSWORD",
                 "APPLYPILOT_GMAIL_USER", "APPLYPILOT_DATA_DIR"):
        monkeypatch.setenv(name, "")
        monkeypatch.delenv(name)
    monkeypatch.setenv("APPLYPILOT_PUBLIC_URL", "https://host.example.org")
    (tmp_path / ".env").write_text(
        "APPLYPILOT_PUBLIC_URL=https://file.example.org\n"
        "APPLYPILOT_GMAIL_USER=sender@example.org\n"
        "APPLYPILOT_GMAIL_APP_PASSWORD=test-only\n", encoding="utf8")
    app = cloud.create_cloud_app()
    with TestClient(app, base_url="https://host.example.org") as client:
        assert client.get(API + "/state").json()["emailLogin"]


def test_required_configuration(monkeypatch):
    monkeypatch.delenv("APPLYPILOT_PUBLIC_URL", raising=False)
    with pytest.raises(RuntimeError):
        Gmail()



ORIGIN = "https://example.test"
ALICE = "first@example.org"
BOB = "second@example.org"


@pytest.fixture
def delivery(monkeypatch, tmp_path):
    for name, value in {
        "APPLYPILOT_PUBLIC_URL": ORIGIN, "APPLYPILOT_OWNER_EMAIL":"",
        "APPLYPILOT_GMAIL_USER":"sender@example.org",
        "APPLYPILOT_GMAIL_APP_PASSWORD":"test-only", "APPLYPILOT_DATA_DIR":str(tmp_path),
    }.items():
        monkeypatch.setenv(name, value)
    # The isolated server only needs the HTML entry point in CI.
    import cloud
    site = tmp_path / "site"
    (site / "dist").mkdir(parents=True)
    (site / "dist/index.html").write_text("Private dashboard")
    monkeypatch.setattr(cloud, "__file__", str(site / "cloud.py"))
    received = {}
    monkeypatch.setattr(Gmail,"deliver",lambda self,address,code:received.update({address:code}))
    return received


def browser(app):
    return TestClient(app, base_url=ORIGIN+API+"/", headers={"Origin":ORIGIN})


def request_code(client, email):
    sent = client.post("otp/request", json={"email":email})
    assert sent.is_success
    assert "Secure" in sent.headers["set-cookie"] and "HttpOnly" in sent.headers["set-cookie"]


def verify(client, code):
    response = client.post("otp/verify", json={"code":code})
    assert response.is_success
    assert "Secure" in response.headers["set-cookie"] and "HttpOnly" in response.headers["set-cookie"]
    client.headers["X-Pilot"]=response.json()["csrf"]


def test_multi_user(delivery, tmp_path):
    app = create_cloud_app()
    alice, bob = browser(app), browser(app)
    assert alice.get("state").json()["emailLogin"]
    assert alice.get("evidence").status_code==401
    assert alice.post("setup",json={"password":"synthetic test only"}).status_code==401
    assert alice.post("otp/request",json={"email":ALICE},headers={"Origin":"https://other.test"}).status_code==403
    assert alice.post("otp/request",json={"email":"invalid address"}).status_code==422
    request_code(alice, ALICE.upper())
    request_code(bob, BOB)
    assert set(delivery)=={ALICE,BOB}
    assert not (tmp_path / "users").exists()
    assert alice.post("otp/request",json={"email":ALICE}).status_code==429
    assert browser(app).post("otp/verify",json={"code":delivery[ALICE]}).status_code==401
    verify(alice,delivery[ALICE])
    verify(bob,delivery[BOB])
    assert alice.post("otp/verify",json={"code":delivery[ALICE]}).status_code==401
    assert alice.post("sessions",json={"password":"synthetic test only"}).status_code==403
    assert alice.post("conversation",json={"mine":True,"text":"Private chat"}).is_success
    assert alice.post("interview",json={"field":"city","answer":"Bristol","confirmed":True}).is_success
    assert len(alice.get("evidence").json())==1
    assert bob.get("evidence").json()=={}
    assert bob.get("conversation").json()==[]
    assert bob.post("exports", json={}).json()["records"]=={}
    assert bob.post("exports",json={},headers={"X-Pilot":alice.headers["X-Pilot"]}).status_code==403
    assert len(list(tmp_path.glob("users/*/bank.sqlite3")))==2
    assert not (tmp_path / "bank.sqlite3").exists()
    assert alice.delete("sessions/current").is_success
    assert alice.get("evidence").status_code==401
    assert bob.get("state").json()["logged"]
    again = create_cloud_app()
    reopen = browser(again)
    reopen.cookies.update(bob.cookies)
    assert reopen.get("state").json()["logged"]
    assert reopen.get("conversation").json()==[]
    request_code(alice:=browser(again),ALICE)
    verify(alice,delivery[ALICE])
    assert alice.get("conversation").json()[0]["text"]=="Private chat"
    assert len(alice.get("evidence").json())==1


def test_legacy_is_not_first_come_first_served(delivery,tmp_path,monkeypatch):
    from test_bank import client_for, add
    old = client_for(tmp_path)
    add(old)
    old.app.state.engine.dispose()
    with pytest.raises(RuntimeError,match="Existing bank"):
        create_cloud_app()
    monkeypatch.setenv("APPLYPILOT_OWNER_EMAIL",ALICE)
    app = create_cloud_app()
    for email,count in ((BOB,0),(ALICE,1)):
        client=browser(app)
        request_code(client,email)
        verify(client,delivery[email])
        assert len(client.get("evidence").json())==count
    monkeypatch.setenv("APPLYPILOT_OWNER_EMAIL",BOB)
    with pytest.raises(RuntimeError,match="legacy owner mismatch"):
        create_cloud_app()


def test_limits_and_expiry(delivery):
    gmail=Gmail()
    key=gmail.issue(ALICE,"browser")
    wrong="111111" if delivery[ALICE]!="111111" else "222222"
    for code in [wrong]*5+[delivery[ALICE]]:
        with pytest.raises(HTTPException) as denied:
            gmail.consume(key,code)
        assert denied.value.status_code==401
    key=gmail.issue(BOB,"browser")
    gmail.pending[key]=(time.monotonic()-1,*gmail.pending[key][1:])
    with pytest.raises(HTTPException) as expired:
        gmail.consume(key,delivery[BOB])
    assert expired.value.status_code==401


def test_hosted_pairing(delivery,monkeypatch):
    import io
    import json
    import zipfile
    import cloud
    from pathlib import Path
    monkeypatch.setattr(cloud,"__file__",str(Path(__file__).resolve().parents[1]/"cloud.py"))
    app=create_cloud_app()
    alice,bob,panel=browser(app),browser(app),browser(app)
    assert panel.get("browser.zip").status_code==401
    for client,email in ((alice,ALICE),(bob,BOB)):
        request_code(client,email)
        verify(client,delivery[email])
    code=alice.post("pairing-codes",json={"queue":True}).json()
    other=bob.post("pairing-codes",json={"queue":True}).json()
    assert len(code["code"])==32
    archive=alice.get("browser.zip")
    with zipfile.ZipFile(io.BytesIO(archive.content)) as bundle:
        assert bundle.testzip() is None
        assert ORIGIN+"/*" in json.loads(bundle.read("manifest.json"))["host_permissions"]
        assert (ORIGIN+API+"/extension/").encode() in bundle.read("worker.js")
        for name in bundle.namelist():
            assert not any(s.encode() in bundle.read(name) for s in [ALICE,BOB,code["code"],"test-only"])
    panel.headers.update({"Origin":"chrome-extension://"+"a"*32,
                          "X-ApplyPilot-Route":code["code"][:16]})
    assert panel.post("conversation",json={"mine":True,"text":"no"}).status_code==403
    handle=panel.post("extension/pair",json={"value":code["code"][16:]}).json()["handle"]
    assert bob.post("pairings/"+code["id"]+"/approve").status_code==409
    assert alice.post("pairings/"+code["id"]+"/approve").is_success
    token=panel.post("extension/token",json={"value":handle}).json()["token"]
    panel.headers["Authorization"]="Bearer "+token
    assert panel.post("extension/queue",json={}).is_success
    assert panel.post("extension/queue",headers={"X-ApplyPilot-Route":other["code"][:16]},json={}).status_code==403
    assert alice.delete("pairings/"+code["id"]).is_success
    assert panel.post("extension/queue",json={}).status_code==403
