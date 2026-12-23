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
