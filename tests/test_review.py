from applications import application
from tools.package_desktop import resources


def test_package_ignores_unrelated_files(tmp_path):
    for name in ("docs/notes.md", "extension/export.json", "dist/assets/index-old.js"):
        path = tmp_path / name
        path.parent.mkdir(parents=True)
        path.write_text("synthetic")
    (tmp_path / "dist/index.html").write_text(
        '<script src="/assets/index-active.js"></script><link href="/assets/index-new.css">'
    )
    paths = set(resources(tmp_path))
    assert {"dist/assets/index-active.js", "dist/assets/index-new.css"} <= paths
    assert paths.isdisjoint({"docs/notes.md", "extension/export.json", "dist/assets/index-old.js"})


def test_single_job_read_is_scoped():
    from sqlalchemy import create_engine

    with create_engine("sqlite://").begin() as db:
        db.exec_driver_sql("CREATE TABLE applications (id TEXT PRIMARY KEY, payload TEXT)")
        db.exec_driver_sql("INSERT INTO applications VALUES (?,?)",
                           [("one", '{"role":"Tester"}'), ("other", "unrelated")])
        assert application(db, "one") == {"role": "Tester"}
        assert application(db, "missing") is None
