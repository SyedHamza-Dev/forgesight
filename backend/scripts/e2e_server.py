"""Run the API against a throwaway database for the browser tests in web/e2e.

From backend/:
    uv run python scripts/e2e_server.py serve   # recreate forgesight_e2e, then serve on port 8001
    uv run python scripts/e2e_server.py replay  # send a short replay through the API and store it
    uv run python scripts/e2e_server.py alerts  # store readings with hot-oil stretches, score them
    uv run python scripts/e2e_server.py drop    # remove forgesight_e2e

Only the forgesight_e2e database is created or dropped; the development database is not touched.
Playwright starts and stops this script (web/playwright.config.ts). While serving, explanation
jobs are run as the worker runs them, with a scripted stand-in for the language model.
"""

import json
import os
import sys
import threading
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
    ("engineer@example.com", "Esha Engineer", "engineer"),
]


class ScriptedExplainer:
    """Stands in for the language model in the browser tests, so they do not need Ollama and
    always see the same explanation. It answers at once from the package's own IDs, plus one
    sentence citing an ID that does not exist, which code must drop."""

    model = "e2e-scripted-model"

    def answer(self, messages: list[dict[str, str]], schema: dict) -> str:
        evidence = json.loads(messages[1]["content"].split("\n", 1)[1])
        flagged = [f["id"] for f in evidence["facts"] if f["outside_february"]]
        return json.dumps(
            {
                "summary": [
                    {"text": "The alert's high windows are the starting point.", "evidence": ["A1"]}
                ],
                "hypotheses": [
                    {"text": "The high readings may come from the test data.", "evidence": flagged}
                ],
                "checks": [
                    {"text": f"The passage {p['id']} could be read first.", "evidence": [p["id"]]}
                    for p in evidence["passages"][:1]
                ],
                "missing": [{"text": "This sentence cites missing evidence.", "evidence": ["Z9"]}],
            }
        )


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
    from app.modules.knowledge import importer

    engine = create_engine(_e2e(app_url))
    with Session(engine) as db:
        for email, name, role in USERS:
            service.create_user(
                db, email=email, display_name=name, password=PASSWORD, role=role, actor_type="cli"
            )
        # Not embedded: search falls back to keywords, with or without Ollama on this machine,
        # so web/e2e/knowledge.spec.ts sees the same results locally and in CI.
        importer.import_documents(db, importer.parse_folder(importer.DEMO_DIR))
        db.commit()
    from app.modules.investigations import jobs

    # Ends with the process, like the server.
    threading.Thread(
        target=jobs.run,
        args=(engine, threading.Event(), ScriptedExplainer()),
        kwargs={"idle_seconds": 0.5},
        daemon=True,
    ).start()
    # Inside a container the port must be reachable from outside it (web/e2e/backend.ts).
    uvicorn.run("app.main:app", host=os.environ.get("E2E_HOST", "127.0.0.1"), port=PORT)


def replay(app_url: str) -> None:
    """Send 30 events, 10 s apart from 2020-02-01 00:00 UTC, then run one worker batch.

    Generated here because CI has no copy of the dataset. web/e2e/machines.spec.ts checks the
    values of the last event.
    """
    import uuid
    from datetime import UTC, datetime, timedelta

    from app.modules.identity import service_credentials
    from app.modules.telemetry.contract import TelemetryEvent
    from app.modules.telemetry.processing import process_batch
    from app.replayer import HttpSender, replay

    engine = create_engine(_e2e(app_url))
    with Session(engine) as db:
        key = service_credentials.create(db, name=f"e2e-{uuid.uuid4().hex[:8]}", scope="ingest")
        db.commit()
    run_id = uuid.uuid4()
    start = datetime(2020, 2, 1, tzinfo=UTC)
    events = [
        TelemetryEvent(
            schema_version=1,
            event_id=uuid.uuid4(),
            machine_id="compressor-001",
            source="replay:e2e",
            replay_run_id=run_id,
            event_time=start + timedelta(seconds=10 * i),
            readings={
                "tp2_bar": 8.95,
                "tp3_bar": 9.36,
                "h1_bar": 9.34,
                "dv_pressure_bar": -0.02,
                "reservoirs_bar": 9.36,
                "motor_current_a": 5.91 if i % 2 else 3.8,
                "oil_temperature_c": 63.4,
            },
            signals={
                "comp": False,
                "dv_electric": True,
                "towers": True,
                "mpg": False,
                "lps": False,
                "pressure_switch": True,
                "oil_level": False,
                "caudal_impulses": True,
            },
        )
        for i in range(30)
    ]
    replay(events, HttpSender(f"http://127.0.0.1:{PORT}", key), speed=None)
    with Session(engine) as db:
        process_batch(db)
        db.commit()
    engine.dispose()


def alerts(app_url: str) -> None:
    """Store two hours of readings in a new replay run from 2020-02-02 00:00 UTC and run the
    detectors on them, as the worker does.

    The compressor idles inside February's normal range, except that the oil reads 150 °C from
    00:15 to 00:35 and from 01:10 to 01:30. The real detection code turns these into alerts;
    web/e2e/triage.spec.ts checks the rule baseline's two (raised 00:30 and 01:25).
    """
    import uuid
    from datetime import UTC, datetime, timedelta

    import app.modules.assets.models  # noqa: F401  (the readings' machines table)
    import app.modules.identity.models  # noqa: F401  (the alerts' users table)
    from app.modules.detection import model
    from app.modules.detection.pipeline import score_runs
    from app.modules.telemetry.models import Reading

    hot = ((15, 35), (70, 90))
    engine = create_engine(_e2e(app_url))
    run_id = uuid.uuid4()
    start = datetime(2020, 2, 2, tzinfo=UTC)
    with Session(engine) as db:
        for second in range(0, 120 * 60, 10):
            minute = second / 60
            db.add(
                Reading(
                    machine_id="compressor-001",
                    replay_run_id=run_id,
                    event_time=start + timedelta(seconds=second),
                    event_id=uuid.uuid4(),
                    source="replay:e2e",
                    tp2_bar=0.0,
                    tp3_bar=9.0,
                    h1_bar=9.0,
                    dv_pressure_bar=0.0,
                    reservoirs_bar=9.0,
                    motor_current_a=0.04,
                    oil_temperature_c=150.0 if any(a <= minute < b for a, b in hot) else 60.0,
                    comp=True,
                    dv_electric=False,
                    towers=True,
                    mpg=True,
                    lps=False,
                    pressure_switch=True,
                    oil_level=True,
                    caudal_impulses=True,
                )
            )
        db.commit()
        detectors = model.load()
        if detectors is None:
            sys.exit("The detector files in backend/models/ could not be loaded.")
        pending = {("compressor-001", run_id)}
        while pending:
            _, pending = score_runs(db, detectors, pending)
            db.commit()
    engine.dispose()


def main() -> None:
    action = sys.argv[1] if len(sys.argv) > 1 else ""
    settings = get_settings()
    if settings.migration_database_url is None:
        sys.exit("MIGRATION_DATABASE_URL is required (see .env.example).")
    owner_url = settings.migration_database_url.get_secret_value()
    if action == "serve":
        serve(owner_url, settings.database_url.get_secret_value())
    elif action == "replay":
        replay(settings.database_url.get_secret_value())
    elif action == "alerts":
        alerts(settings.database_url.get_secret_value())
    elif action == "drop":
        _recreate(owner_url, create=False)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
