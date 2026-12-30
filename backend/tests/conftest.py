import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.config import get_settings

TEST_DATABASE = "forgesight_test"


def _test_url(url: str) -> str:
    return make_url(url).set(database=TEST_DATABASE).render_as_string(hide_password=False)


@pytest.fixture(scope="session")
def engines():
    """(owner engine, application-role engine) for a throwaway database."""
    settings = get_settings()
    owner_url = settings.migration_database_url.get_secret_value()
    app_url = settings.database_url.get_secret_value()

    admin = create_engine(owner_url, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f"DROP DATABASE IF EXISTS {TEST_DATABASE} WITH (FORCE)"))
        connection.execute(text(f"CREATE DATABASE {TEST_DATABASE}"))

    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("MIGRATION_DATABASE_URL", _test_url(owner_url))
        patch.setenv("DATABASE_URL", _test_url(app_url))
        get_settings.cache_clear()
        config = Config("alembic.ini")
        command.upgrade(config, "head")
        # The migration must also be reversible.
        command.downgrade(config, "base")
        command.upgrade(config, "head")
    get_settings.cache_clear()

    owner = create_engine(_test_url(owner_url))
    app = create_engine(_test_url(app_url))
    yield owner, app
    owner.dispose()
    app.dispose()
    with admin.connect() as connection:
        connection.execute(text(f"DROP DATABASE {TEST_DATABASE} WITH (FORCE)"))
    admin.dispose()


@pytest.fixture
def clean_tables(engines):
    owner, _ = engines
    with owner.begin() as connection:
        connection.execute(
            text(
                "TRUNCATE users, sessions, machine_assignments, audit_log, service_credentials,"
                " telemetry_inbox, telemetry_rejected, readings, worker_heartbeats,"
                " window_scores, alerts, detection_cursors, documents, passages, investigations,"
                " explanations, tickets, ticket_changes CASCADE"
            )
        )
