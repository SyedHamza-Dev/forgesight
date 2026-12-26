"""Stored readings and worker heartbeats."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.engine import make_url

from app.config import get_settings

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

MEASUREMENTS = (
    "tp2_bar",
    "tp3_bar",
    "h1_bar",
    "dv_pressure_bar",
    "reservoirs_bar",
    "motor_current_a",
    "oil_temperature_c",
)
SIGNALS = (
    "comp",
    "dv_electric",
    "towers",
    "mpg",
    "lps",
    "pressure_switch",
    "oil_level",
    "caudal_impulses",
)


def upgrade() -> None:
    op.create_table(
        "readings",
        sa.Column("machine_id", sa.String(50), sa.ForeignKey("machines.id"), nullable=False),
        sa.Column("replay_run_id", sa.Uuid, nullable=False),
        sa.Column("event_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("event_id", sa.Uuid, nullable=False),
        sa.Column("source", sa.String(50), nullable=False),
        sa.Column(
            "ingested_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        *(sa.Column(name, sa.Double, nullable=False) for name in MEASUREMENTS),
        *(sa.Column(name, sa.Boolean, nullable=False) for name in SIGNALS),
        # The idempotency key (docs/architecture/event-contract.md). Its index also serves
        # the time-range queries for one machine and run.
        sa.PrimaryKeyConstraint("machine_id", "replay_run_id", "event_time", name="readings_pkey"),
    )
    op.create_table(
        "worker_heartbeats",
        sa.Column("name", sa.String(50), primary_key=True),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_batch", sa.Integer, nullable=False),
        sa.Column("total_processed", sa.BigInteger, nullable=False),
    )

    role = op.get_bind().dialect.identifier_preparer.quote(
        make_url(get_settings().database_url.get_secret_value()).username
    )
    op.execute(f"GRANT SELECT, INSERT ON readings TO {role}")
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON worker_heartbeats TO {role}")


def downgrade() -> None:
    op.drop_table("worker_heartbeats")
    op.drop_table("readings")
