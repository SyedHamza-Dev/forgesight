"""Embedding vector per passage (M4 step 4.4). A plain array: see ADR-0012."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.engine import make_url

from app.config import get_settings

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("passages", sa.Column("embedding", sa.ARRAY(sa.Double)))
    op.add_column("passages", sa.Column("embedding_model", sa.String(100)))
    op.create_check_constraint(
        "passages_embedding_check",
        "passages",
        "(embedding IS NULL) = (embedding_model IS NULL)",
    )
    role = op.get_bind().dialect.identifier_preparer.quote(
        make_url(get_settings().database_url.get_secret_value()).username
    )
    # Vectors are added after the passages, possibly by a later import.
    op.execute(f"GRANT UPDATE (embedding, embedding_model) ON passages TO {role}")


def downgrade() -> None:
    role = op.get_bind().dialect.identifier_preparer.quote(
        make_url(get_settings().database_url.get_secret_value()).username
    )
    op.execute(f"REVOKE UPDATE (embedding, embedding_model) ON passages FROM {role}")
    op.drop_constraint("passages_embedding_check", "passages", type_="check")
    op.drop_column("passages", "embedding_model")
    op.drop_column("passages", "embedding")
