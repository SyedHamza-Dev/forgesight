from app.config import Settings

APP = "postgresql+psycopg://forgesight_app:p%40ss@127.0.0.1:5432/forgesight"
OWNER = "postgresql+psycopg://forgesight:owner@127.0.0.1:5432/forgesight"


def settings(**values) -> Settings:
    return Settings(_env_file=None, database_url=APP, migration_database_url=OWNER, **values)


def test_database_host_replaces_only_the_host_in_both_urls(monkeypatch):
    monkeypatch.delenv("DATABASE_HOST", raising=False)

    changed = settings(database_host="db")

    assert changed.database_url.get_secret_value() == APP.replace("127.0.0.1", "db")
    assert changed.migration_database_url.get_secret_value() == OWNER.replace("127.0.0.1", "db")


def test_without_database_host_the_urls_stay_as_written(monkeypatch):
    monkeypatch.delenv("DATABASE_HOST", raising=False)

    unchanged = settings()

    assert unchanged.database_url.get_secret_value() == APP
    assert unchanged.migration_database_url.get_secret_value() == OWNER
