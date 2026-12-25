"""Users, sessions, machines, assignments, audit log and the application role."""

import sqlalchemy as sa
from alembic import op
from psycopg import sql
from sqlalchemy.engine import make_url

from app.config import get_settings

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def _timestamp(name: str, *, nullable: bool = False, default: bool = True) -> sa.Column:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        nullable=nullable,
        server_default=sa.func.now() if default else None,
    )


def _create_app_role() -> str:
    """Create the restricted login named in DATABASE_URL and return its name."""
    url = make_url(get_settings().database_url.get_secret_value())
    connection = op.get_bind().connection.driver_connection
    name = sql.Identifier(url.username)
    exists = connection.execute(
        "SELECT 1 FROM pg_roles WHERE rolname = %s", (url.username,)
    ).fetchone()
    if not exists:
        connection.execute(sql.SQL("CREATE ROLE {} LOGIN").format(name))
    connection.execute(sql.SQL("ALTER ROLE {} PASSWORD {}").format(name, sql.Literal(url.password)))
    return url.username


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer, sa.Identity(), primary_key=True),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("display_name", sa.String(100), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("role", sa.String(20), nullable=False),
        sa.Column("is_active", sa.Boolean, nullable=False, server_default="true"),
        _timestamp("created_at"),
        sa.CheckConstraint("role IN ('operator', 'engineer', 'admin')", name="users_role_check"),
        sa.CheckConstraint("email = lower(email)", name="users_email_lowercase_check"),
        sa.UniqueConstraint("email", name="users_email_key"),
    )
    op.create_table(
        "sessions",
        sa.Column("id", sa.Integer, sa.Identity(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer,
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("csrf_token_hash", sa.String(64), nullable=False),
        _timestamp("created_at"),
        _timestamp("last_seen_at"),
        _timestamp("expires_at", default=False),
        _timestamp("revoked_at", nullable=True, default=False),
        sa.UniqueConstraint("token_hash", name="sessions_token_hash_key"),
    )
    op.create_index("ix_sessions_user_id", "sessions", ["user_id"])
    machines = op.create_table(
        "machines",
        sa.Column("id", sa.String(50), primary_key=True),
        sa.Column("name", sa.String(100), nullable=False),
        _timestamp("created_at"),
    )
    op.bulk_insert(machines, [{"id": "compressor-001", "name": "Air compressor (MetroPT-3)"}])
    op.create_table(
        "machine_assignments",
        sa.Column(
            "user_id",
            sa.Integer,
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "machine_id",
            sa.String(50),
            sa.ForeignKey("machines.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )
    op.create_table(
        "audit_log",
        sa.Column("id", sa.Integer, sa.Identity(), primary_key=True),
        _timestamp("occurred_at"),
        sa.Column("actor_type", sa.String(20), nullable=False),
        sa.Column("actor_id", sa.String(50)),
        sa.Column("action", sa.String(100), nullable=False),
        sa.Column("resource_type", sa.String(50)),
        sa.Column("resource_id", sa.String(100)),
        sa.Column("outcome", sa.String(10), nullable=False),
        sa.Column("request_id", sa.String(64)),
        sa.CheckConstraint(
            "outcome IN ('allowed', 'denied', 'failed')", name="audit_outcome_check"
        ),
    )
    op.create_index("ix_audit_log_occurred_at", "audit_log", ["occurred_at"])

    role = op.get_bind().dialect.identifier_preparer.quote(_create_app_role())
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON users, sessions TO {role}")
    op.execute(f"GRANT SELECT, INSERT, DELETE ON machine_assignments TO {role}")
    op.execute(f"GRANT SELECT ON machines TO {role}")
    op.execute(f"GRANT SELECT, INSERT ON audit_log TO {role}")


def downgrade() -> None:
    # The role is shared by all databases in the cluster, so it is left in place.
    for table in ("audit_log", "machine_assignments", "machines", "sessions", "users"):
        op.drop_table(table)
