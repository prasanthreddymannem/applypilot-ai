"""Store one versioned application aggregate per attempt."""
from alembic import op

revision = "m3"
down_revision = "m2"


def upgrade():
    op.execute("CREATE TABLE applications (id TEXT PRIMARY KEY, payload TEXT NOT NULL)")
    op.execute("PRAGMA user_version=3")
