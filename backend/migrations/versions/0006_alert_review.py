"""Who acknowledged and resolved an alert, and the outcome (M3 step 3.5)."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

COLUMNS = (
    "acknowledged_at",
    "acknowledged_by",
    "resolved_at",
    "resolved_by",
    "outcome",
    "resolution_note",
)


def upgrade() -> None:
    op.add_column("alerts", sa.Column("acknowledged_at", sa.DateTime(timezone=True)))
    op.add_column("alerts", sa.Column("acknowledged_by", sa.Integer, sa.ForeignKey("users.id")))
    op.add_column("alerts", sa.Column("resolved_at", sa.DateTime(timezone=True)))
    op.add_column("alerts", sa.Column("resolved_by", sa.Integer, sa.ForeignKey("users.id")))
    op.add_column("alerts", sa.Column("outcome", sa.String(20)))
    op.add_column("alerts", sa.Column("resolution_note", sa.String(2000)))
    op.create_check_constraint(
        "alerts_outcome_check",
        "alerts",
        "outcome IN ('fault_found', 'no_fault_found', 'inconclusive')",
    )
    op.create_check_constraint(
        "alerts_resolution_check",
        "alerts",
        "(resolved_at IS NULL) = (resolved_by IS NULL)"
        " AND (resolved_at IS NULL) = (outcome IS NULL)"
        " AND (resolved_at IS NULL) = (resolution_note IS NULL)",
    )
    # The application role already has UPDATE on alerts (migration 0005).


def downgrade() -> None:
    op.drop_constraint("alerts_resolution_check", "alerts", type_="check")
    op.drop_constraint("alerts_outcome_check", "alerts", type_="check")
    for column in reversed(COLUMNS):
        op.drop_column("alerts", column)
