"""Bounded local conversation history, excluded from JSON exports."""
from alembic import op

revision = "m5"
down_revision = "m4"


def upgrade():
    op.execute("""CREATE TABLE conversation (
        id INTEGER PRIMARY KEY, mine INTEGER NOT NULL, text TEXT NOT NULL)""")
    op.execute("""CREATE TABLE agent_reviews (
        job TEXT PRIMARY KEY REFERENCES applications(id) ON DELETE CASCADE,
        step TEXT NOT NULL)""")
    op.execute("PRAGMA user_version=5")
