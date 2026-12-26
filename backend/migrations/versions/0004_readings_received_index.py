"""Index to find a machine's most recently received reading (latest replay run, freshness)."""

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("readings_machine_ingested_idx", "readings", ["machine_id", "ingested_at"])


def downgrade() -> None:
    op.drop_index("readings_machine_ingested_idx", table_name="readings")
