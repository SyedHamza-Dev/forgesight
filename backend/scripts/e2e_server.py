"""Run the API against a throwaway database for the browser tests in web/e2e.

From backend/:
    uv run python scripts/e2e_server.py serve   # recreate forgesight_e2e, then serve on port 8001
    uv run python scripts/e2e_server.py drop    # remove forgesight_e2e

Only the forgesight_e2e database is created or dropped; the development database is not touched.
Playwright starts and stops this script (web/playwright.config.ts).
"""

import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
os.chdir(BACKEND)  # alembic.ini and its paths are relative to backend/

import uvicorn  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.config import get_settings  # noqa: E402

DATABASE = "forgesight_e2e"
PORT = 8001
# Test-only accounts, also listed in web/e2e/helpers.ts.
PASSWORD = "e2e-password-123"
USERS = [
    ("admin@example.com", "Ayesha Admin", "admin"),
    ("operator@example.com", "Omar Operator", "operator"),
]


def _e2e(url: str) -> str:
    return make_url(url).set(database=DATABASE).render_as_string(hide_password=False)


def _recreate(owner_url: str, *, create: bool) -> None:
    engine = create_engine(owner_url, isolation_level="AUTOCOMMIT")
    with engine.connect() as connection:
        connection.execute(text(f"DROP DATABASE IF EXISTS {DATABASE} WITH (FORCE)"))
        if create:
            connection.execute(text(f"CREATE DATABASE {DATABASE}"))
    engine.dispose()


def serve(owner_url: str, app_url: str) -> None:
    _recreate(owner_url, create=True)
    os.environ["MIGRATION_DATABASE_URL"] = _e2e(owner_url)
    os.environ["DATABASE_URL"] = _e2e(app_url)
    get_settings.cache_clear()
    command.upgrade(Config("alembic.ini"), "head")

    from app.modules.identity import service

    engine = create_engine(_e2e(app_url))
    with Session(engine) as db:
        for email, name, role in USERS:
            service.create_user(
                db, email=email, display_name=name, password=PASSWORD, role=role, actor_type="cli"
            )
        db.commit()
    engine.dispose()
    uvicorn.run("app.main:app", host="127.0.0.1", port=PORT)


def main() -> None:
    action = sys.argv[1] if len(sys.argv) > 1 else ""
    settings = get_settings()
    if settings.migration_database_url is None:
        sys.exit("MIGRATION_DATABASE_URL is required (see .env.example).")
    owner_url = settings.migration_database_url.get_secret_value()
    if action == "serve":
        serve(owner_url, settings.database_url.get_secret_value())
    elif action == "drop":
        _recreate(owner_url, create=False)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
