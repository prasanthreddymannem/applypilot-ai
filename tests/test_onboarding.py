from test_bank import client_for, CREDENTIALS
from onboarding import store_resume


def test_confirmed_interview(tmp_path):
    client = client_for(tmp_path)
    answer = dict(field="notice period", answer="30 days", confirmed=False, share=True)
    assert client.post("interview", json=answer).status_code == 422
    answer["confirmed"] = True
    key = client.post("interview", json=answer).json()["id"]
    assert client.post("interview", json=answer).status_code == 409
    assert client.post("interview", json=dict(answer, field="skill experience")).status_code == 422
    private = client.post("interview", json=dict(answer, field="skill experience",
                          topic="Java", answer="2 years")).json()["id"]
    rows = client_for(tmp_path).get("evidence").json()
    assert rows[key]["status"] == "Verified" and not rows[key]["private"]
    assert rows[private]["private"] and rows[private]["context"].endswith("Java")
    assert client.delete("evidence/"+key, headers={"If-Match":"2"}).is_success


def test_library_persistence_and_privacy(tmp_path):
    from resumes import fixture
    client = client_for(tmp_path)
    raw = fixture(1, "pdf")[0]
    for name in ("first.pdf", "duplicate.pdf"):
        store_resume(client.app.state.engine, raw, name, "pdf")
    client = client_for(tmp_path)
    item, = client.get("resumes").json()
    url = "resumes/"+item["id"]
    assert client.get(url).content == raw
    export = client.post("exports", json=CREDENTIALS)
    assert export.is_success and "first.pdf" not in export.text
    client.delete("sessions/current")
    assert client.get(url).status_code == 401
    client = client_for(tmp_path)
    assert client.delete(url).is_success
    assert client.get(url).status_code == 404
    assert client.get("resumes").json() == []


def test_gemini_setup_requires_consent(tmp_path):
    client = client_for(tmp_path)
    body = dict(lite="gemini-3.1-flash-lite", flash="gemini-3.6-flash", consent=False)
    assert client.post("gemini/test", json=body).status_code == 422
    assert client.post("gemini/test", json=dict(body, lite="https://example.org")).status_code == 422
    client.delete("sessions/current")
    assert client.get("gemini").status_code == 401
    assert client.delete("gemini").status_code == 401
