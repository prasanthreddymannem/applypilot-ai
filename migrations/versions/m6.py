"""One search per profile and optional practice progress linked to saved jobs."""
from alembic import op

revision = "m6"
down_revision = "m5"


def upgrade():
    op.execute("""CREATE TABLE search_task (
        id INTEGER PRIMARY KEY CHECK(id=1), revision TEXT NOT NULL,
        payload TEXT NOT NULL, due INTEGER, lease INTEGER NOT NULL DEFAULT 0)""")
    op.execute("""CREATE TABLE practice (
        job TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
        payload TEXT NOT NULL)""")
    op.execute("PRAGMA user_version=6")
