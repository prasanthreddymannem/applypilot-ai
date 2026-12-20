import sqlite3
from uuid import uuid4

from bank import passwords
from test_bank import client_for, ENTRY, CREDENTIALS


def test_m1_adoption(tmp_path):
    db = sqlite3.connect(tmp_path / "bank.sqlite3")
    db.executescript("""
        CREATE TABLE owner(id INTEGER PRIMARY KEY, hash TEXT NOT NULL);
        CREATE TABLE sessions(token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
        CREATE TABLE revisions(id TEXT, version INTEGER, payload TEXT, PRIMARY KEY(id,version));
        PRAGMA user_version=1;
    """)
    db.execute("INSERT INTO owner VALUES(1,?)", (passwords.hash(CREDENTIALS["password"]),))
    key = str(uuid4())
    for version in (1, 2):
        db.execute("INSERT INTO revisions VALUES(?,?,json_object('version',?,'source','M1'))",
                   (key, version, version))
    db.commit()
    original = db.execute("SELECT * FROM revisions").fetchall()
    client = client_for(tmp_path)
    assert len(client.get("evidence/"+key).json()) == 2
    assert db.execute("SELECT * FROM revisions").fetchall() == original
    assert db.execute("SELECT version_num FROM alembic_version").fetchone() == ("m4",)
    backup = sqlite3.connect(next(tmp_path.glob("pre-m2-*.sqlite3")))
    assert backup.execute("PRAGMA user_version").fetchone() == (1,)
    assert backup.execute("SELECT * FROM revisions").fetchall() == original
    backup.close()
    db.close()


def test_atomic_review_and_retry(tmp_path):
    client = client_for(tmp_path)
    item = dict(ENTRY, excerpt="Original story")
    batch = {"request_id": str(uuid4()), "selected": [item, dict(item, title=" ")]}
    url = "imports/commit"
    assert client.post(url, json=batch).status_code == 422
    assert client.get("evidence").json() == {}
    batch["selected"] = [item, item]
    for _ in range(2):
        assert client.post(url, json=batch).json() == {"added": 1}
    batch["request_id"] = str(uuid4())
    assert client.post(url, json=batch).json() == {"added": 0}
    records = client.get("evidence").json()
    assert len(records) == 1
    row = next(iter(records.values()))
    assert row["excerpt"] == item["excerpt"] and row["status"] == "Verified"
    assert client.post("imports/pdf/extract", content=b"x"*(10485760+1)).status_code == 413
    assert client.post("imports/doc/extract", content=b"bad").status_code == 422
