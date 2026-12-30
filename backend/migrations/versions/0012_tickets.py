"""Maintenance tickets and their history (M5 step 5.6)."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.engine import make_url

from app.config import get_settings

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def _now(name: str) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.create_table(
        "tickets",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "investigation_id",
            sa.BigInteger,
            sa.ForeignKey("investigations.id"),
            nullable=False,
            unique=True,
        ),
        sa.Column("machine_id", sa.String(50), sa.ForeignKey("machines.id"), nullable=False),
        sa.Column("title", sa.String(150), nullable=False),
        sa.Column("note", sa.String(2000), nullable=False),
        sa.Column("priority", sa.String(20), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("created_by", sa.Integer, sa.ForeignKey("users.id"), nullable=False),
        _now("created_at"),
        sa.CheckConstraint("priority IN ('low', 'medium', 'high')", name="tickets_priority_check"),
        sa.CheckConstraint(
            "status IN ('open', 'in_progress', 'done', 'cancelled')", name="tickets_status_check"
        ),
    )
    op.create_table(
        "ticket_changes",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column("ticket_id", sa.BigInteger, sa.ForeignKey("tickets.id"), nullable=False),
        sa.Column("field", sa.String(20), nullable=False),
        sa.Column("old", sa.String(20), nullable=False),
        sa.Column("new", sa.String(20), nullable=False),
        sa.Column("changed_by", sa.Integer, sa.ForeignKey("users.id"), nullable=False),
        _now("changed_at"),
    )
    op.create_index("ticket_changes_ticket_idx", "ticket_changes", ["ticket_id"])

    role = op.get_bind().dialect.identifier_preparer.quote(
        make_url(get_settings().database_url.get_secret_value()).username
    )
    # Only the status and priority of a ticket can change, and its history can only grow.
    op.execute(f"GRANT SELECT, INSERT, UPDATE (status, priority) ON tickets TO {role}")
    op.execute(f"GRANT SELECT, INSERT ON ticket_changes TO {role}")


def downgrade() -> None:
    op.drop_table("ticket_changes")
    op.drop_table("tickets")
