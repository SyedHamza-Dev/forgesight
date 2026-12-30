"""Investigations and their evidence packages (M5 step 5.3)."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import make_url

from app.config import get_settings

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "investigations",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column("alert_id", sa.BigInteger, sa.ForeignKey("alerts.id"), nullable=False),
        sa.Column("machine_id", sa.String(50), sa.ForeignKey("machines.id"), nullable=False),
        sa.Column("created_by", sa.Integer, sa.ForeignKey("users.id"), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("package", JSONB, nullable=False),
    )
    op.create_index("investigations_alert_idx", "investigations", ["alert_id"])

    role = op.get_bind().dialect.identifier_preparer.quote(
        make_url(get_settings().database_url.get_secret_value()).username
    )
    # No UPDATE or DELETE: a package never changes after it is stored.
    op.execute(f"GRANT SELECT, INSERT ON investigations TO {role}")


def downgrade() -> None:
    op.drop_table("investigations")
