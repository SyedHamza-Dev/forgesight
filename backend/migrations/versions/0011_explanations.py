"""Explanations of investigations, and their worker jobs (M5 step 5.4)."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import make_url

from app.config import get_settings

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "explanations",
        sa.Column(
            "investigation_id",
            sa.BigInteger,
            sa.ForeignKey("investigations.id"),
            primary_key=True,
        ),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("attempts", sa.Integer, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("started_at", sa.DateTime(timezone=True)),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("model", sa.String(100)),
        sa.Column("prompt_version", sa.String(20)),
        sa.Column("result", JSONB),
        sa.Column("dropped", JSONB),
        sa.Column("failure", sa.String(200)),
        sa.CheckConstraint(
            "status IN ('pending', 'running', 'done', 'failed')", name="explanations_status_check"
        ),
    )
    op.create_index("explanations_status_idx", "explanations", ["status", "created_at"])

    role = op.get_bind().dialect.identifier_preparer.quote(
        make_url(get_settings().database_url.get_secret_value()).username
    )
    # The worker updates the job as it runs; nothing deletes one.
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON explanations TO {role}")


def downgrade() -> None:
    op.drop_table("explanations")
