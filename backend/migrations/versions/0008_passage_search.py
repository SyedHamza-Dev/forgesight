"""Full-text search vector on passages (M4 step 4.3)."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import TSVECTOR

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

EXPRESSION = "to_tsvector('english'::regconfig, (section::text || ' '::text) || text)"


def upgrade() -> None:
    op.add_column(
        "passages",
        sa.Column("search_vector", TSVECTOR, sa.Computed(EXPRESSION, persisted=True)),
    )
    op.create_index("passages_search_idx", "passages", ["search_vector"], postgresql_using="gin")


def downgrade() -> None:
    op.drop_index("passages_search_idx", table_name="passages")
    op.drop_column("passages", "search_vector")
