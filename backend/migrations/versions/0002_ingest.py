"""Service credentials, telemetry inbox and rejected events."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import make_url

from app.config import get_settings

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def _now(name: str, *, nullable: bool = False, default: bool = True) -> sa.Column:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        nullable=nullable,
        server_default=sa.func.now() if default else None,
    )


def upgrade() -> None:
    op.create_table(
        "service_credentials",
        sa.Column("id", sa.Integer, sa.Identity(), primary_key=True),
        sa.Column("name", sa.String(50), nullable=False),
        sa.Column("scope", sa.String(20), nullable=False),
        sa.Column("key_hash", sa.String(64), nullable=False),
        _now("created_at"),
        _now("last_used_at", nullable=True, default=False),
        _now("revoked_at", nullable=True, default=False),
        sa.CheckConstraint("scope IN ('ingest')", name="service_credentials_scope_check"),
        sa.UniqueConstraint("name", name="service_credentials_name_key"),
        sa.UniqueConstraint("key_hash", name="service_credentials_key_hash_key"),
    )
    op.create_table(
        "telemetry_inbox",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        _now("received_at"),
        sa.Column(
            "credential_id",
            sa.Integer,
            sa.ForeignKey("service_credentials.id"),
            nullable=False,
        ),
        sa.Column("payload", JSONB, nullable=False),
        sa.Column("attempts", sa.Integer, nullable=False, server_default="0"),
        sa.Column("last_error", sa.String(500)),
    )
    op.create_table(
        "telemetry_rejected",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        _now("received_at"),
        sa.Column("credential_id", sa.Integer, sa.ForeignKey("service_credentials.id")),
        sa.Column("payload", sa.Text, nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
    )

    role = op.get_bind().dialect.identifier_preparer.quote(
        make_url(get_settings().database_url.get_secret_value()).username
    )
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON service_credentials TO {role}")
    # The worker (step 2.3) reads, updates and deletes inbox rows as it processes them.
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON telemetry_inbox TO {role}")
    op.execute(f"GRANT SELECT, INSERT ON telemetry_rejected TO {role}")


def downgrade() -> None:
    for table in ("telemetry_rejected", "telemetry_inbox", "service_credentials"):
        op.drop_table(table)
