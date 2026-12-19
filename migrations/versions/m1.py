"""Adopt the original bank in place, or create it on a fresh install."""
from alembic import op
from sqlalchemy import inspect

revision = "m1"
down_revision = None


def upgrade():
    conn = op.get_bind()
    version = conn.exec_driver_sql("PRAGMA user_version").scalar()
    if version == 1:
        inspector = inspect(conn)
        for table, columns in {"owner": {"id", "hash"}, "sessions": {"token", "expires"},
                               "revisions": {"id", "version", "payload"}}.items():
            if {col["name"] for col in inspector.get_columns(table)} != columns:
                raise RuntimeError("Unexpected M1 database layout")
        return
    if version != 0:
        raise RuntimeError("Unknown bank version")
    op.execute("CREATE TABLE owner (id INTEGER PRIMARY KEY CHECK(id=1), hash TEXT NOT NULL)")
    op.execute("CREATE TABLE sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL)")
    op.execute("""CREATE TABLE revisions (
        id TEXT NOT NULL, version INTEGER NOT NULL, payload TEXT NOT NULL,
        PRIMARY KEY(id, version))""")
    op.execute("PRAGMA user_version=1")
