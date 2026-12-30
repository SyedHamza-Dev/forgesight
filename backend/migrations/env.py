from alembic import context
from sqlalchemy import create_engine

import app.modules.alerts.models  # noqa: F401
import app.modules.assets.models  # noqa: F401
import app.modules.audit.models  # noqa: F401
import app.modules.detection.models  # noqa: F401
import app.modules.identity.models  # noqa: F401
import app.modules.investigations.models  # noqa: F401
import app.modules.knowledge.models  # noqa: F401
import app.modules.telemetry.models  # noqa: F401
import app.modules.tickets.models  # noqa: F401
from app.config import get_settings
from app.db import Base

url = get_settings().migration_database_url
if url is None:
    raise RuntimeError("Set MIGRATION_DATABASE_URL to run migrations.")

engine = create_engine(url.get_secret_value())
with engine.connect() as connection:
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()
