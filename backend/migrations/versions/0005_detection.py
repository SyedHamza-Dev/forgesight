"""Window scores, alerts and detection cursors (M3 step 3.4)."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import make_url

from app.config import get_settings

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def _time(name: str, *, nullable: bool = False) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def _key() -> list[sa.Column]:
    return [
        sa.Column("machine_id", sa.String(50), sa.ForeignKey("machines.id"), nullable=False),
        sa.Column("replay_run_id", sa.Uuid, nullable=False),
        sa.Column("model_version", sa.String(50), nullable=False),
    ]


def upgrade() -> None:
    op.create_table(
        "window_scores",
        *_key(),
        _time("window_start"),
        sa.Column("row_count", sa.Integer, nullable=False),
        sa.Column("features", JSONB, nullable=False),
        sa.Column("rule_score", sa.Double, nullable=False),
        sa.Column("forest_score", sa.Double),
        sa.PrimaryKeyConstraint(
            "machine_id",
            "replay_run_id",
            "model_version",
            "window_start",
            name="window_scores_pkey",
        ),
    )
    op.create_table(
        "alerts",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        *_key(),
        sa.Column("detector", sa.String(30), nullable=False),
        sa.Column("threshold", sa.Double, nullable=False),
        _time("started_at"),
        _time("raised_at"),
        _time("ended_at"),
        _time("cleared_at", nullable=True),
        sa.Column("peak_score", sa.Double, nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint(
            "detector IN ('rule_baseline', 'isolation_forest')", name="alerts_detector_check"
        ),
        sa.UniqueConstraint(
            "machine_id",
            "replay_run_id",
            "model_version",
            "detector",
            "started_at",
            name="alerts_window_key",
        ),
    )
    op.create_index("alerts_machine_raised_idx", "alerts", ["machine_id", "raised_at"])
    op.create_table(
        "detection_cursors",
        *_key(),
        # The last window that was scored or found unobserved.
        _time("last_window_start"),
        sa.Column("state", JSONB, nullable=False),
        sa.PrimaryKeyConstraint(
            "machine_id", "replay_run_id", "model_version", name="detection_cursors_pkey"
        ),
    )
    # The detection mode the worker runs in, for /health.
    op.add_column("worker_heartbeats", sa.Column("detail", sa.String(50)))

    role = op.get_bind().dialect.identifier_preparer.quote(
        make_url(get_settings().database_url.get_secret_value()).username
    )
    op.execute(f"GRANT SELECT, INSERT ON window_scores TO {role}")
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON alerts TO {role}")
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON detection_cursors TO {role}")


def downgrade() -> None:
    op.drop_column("worker_heartbeats", "detail")
    for table in ("detection_cursors", "alerts", "window_scores"):
        op.drop_table(table)
