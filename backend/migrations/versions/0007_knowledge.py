"""Documents and their passages (M4 step 4.2)."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.engine import make_url

from app.config import get_settings

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "documents",
        sa.Column("id", sa.String(20), primary_key=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("version", sa.Integer, nullable=False),
        sa.Column("audience", sa.String(20), nullable=False),
        sa.Column("label", sa.String(300), nullable=False),
        sa.Column("source_file", sa.String(200), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column(
            "imported_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint("audience IN ('all', 'engineer')", name="documents_audience_check"),
    )
    op.create_table(
        "passages",
        sa.Column("id", sa.BigInteger, sa.Identity(), primary_key=True),
        sa.Column(
            "document_id",
            sa.String(20),
            sa.ForeignKey("documents.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("position", sa.Integer, nullable=False),
        sa.Column("section", sa.String(200), nullable=False),
        sa.Column("text", sa.Text, nullable=False),
        sa.UniqueConstraint("document_id", "position", name="passages_document_position_key"),
    )

    role = op.get_bind().dialect.identifier_preparer.quote(
        make_url(get_settings().database_url.get_secret_value()).username
    )
    # Importing replaces a changed document's passages, so passages need DELETE.
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON documents TO {role}")
    op.execute(f"GRANT SELECT, INSERT, DELETE ON passages TO {role}")


def downgrade() -> None:
    op.drop_table("passages")
    op.drop_table("documents")
