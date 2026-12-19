"""Record import receipts for safe replay without retaining resume text."""
from alembic import op

revision = "m2"
down_revision = "m1"


def upgrade():
    op.execute("""CREATE TABLE import_receipts (
        request_id TEXT PRIMARY KEY, digest TEXT NOT NULL, added INTEGER NOT NULL)""")
    op.execute("PRAGMA user_version=2")
