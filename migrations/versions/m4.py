"""Local resume library and optional Gemini setup. No key material."""
from alembic import op

revision = "m4"
down_revision = "m3"


def upgrade():
    op.execute("""CREATE TABLE resumes (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, digest TEXT NOT NULL UNIQUE,
        content BLOB NOT NULL, created TEXT NOT NULL)""")
    op.execute("""CREATE TABLE assistant_settings (
        id INTEGER PRIMARY KEY CHECK(id=1), lite TEXT NOT NULL, flash TEXT NOT NULL,
        retry_after INTEGER NOT NULL DEFAULT 0)""")
    op.execute("INSERT INTO assistant_settings VALUES(1,'gemini-3.1-flash-lite','gemini-3.6-flash',0)")
    op.execute("CREATE TABLE assistant_usage(day TEXT PRIMARY KEY, attempts INTEGER NOT NULL)")
    op.execute("PRAGMA user_version=4")
