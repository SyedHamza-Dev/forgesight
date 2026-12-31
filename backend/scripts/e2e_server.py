"""Run the API against a throwaway database for the browser tests in web/e2e.

From backend/:
    uv run python scripts/e2e_server.py serve   # recreate forgesight_e2e, then serve on port 8001
    uv run python scripts/e2e_server.py replay  # send a short replay through the API and store it
    uv run python scripts/e2e_server.py arrive 5 9.5  # the next 5 minutes of a run, up to 9.5 bar
                                                      # (third number: minutes missing before)
    uv run python scripts/e2e_server.py quiet   # as if nothing had arrived for an hour
    uv run python scripts/e2e_server.py alerts  # store readings with hot-oil stretches, score them
    uv run python scripts/e2e_server.py explained  # an investigation with a real model's words
    uv run python scripts/e2e_server.py leak    # the demonstration's leak, stopped half-way
    uv run python scripts/e2e_server.py drop    # remove forgesight_e2e

Only the forgesight_e2e database is created or dropped; the development database is not touched.
Playwright starts and stops this script (web/playwright.config.ts). While serving, explanation
jobs are run as the worker runs them, with a scripted stand-in for the language model.
"""

import json
import os
import sys
import threading
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))
os.chdir(BACKEND)  # alembic.ini and its paths are relative to backend/

import uvicorn  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from sqlalchemy import create_engine, select, text  # noqa: E402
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
MACHINE = "compressor-001"
ARRIVING_RUN = uuid.UUID("a77171e5-0000-4000-8000-000000000001")  # the run `arrive` adds to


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
    host = os.environ.get("E2E_HOST", "127.0.0.1")
    # Idle connections stay open as in compose.yaml, which says why.
    uvicorn.run("app.main:app", host=host, port=PORT, timeout_keep_alive=3600)


def _send(app_url: str, events: list) -> None:
    """Send events through the ingest API, then store them as the worker does."""
    from app.modules.identity import service_credentials
    from app.modules.telemetry.processing import process_batch
    from app.replayer import HttpSender, replay

    engine = create_engine(_e2e(app_url))
    with Session(engine) as db:
        key = service_credentials.create(db, name=f"e2e-{uuid.uuid4().hex[:8]}", scope="ingest")
        db.commit()
    replay(events, HttpSender(f"http://127.0.0.1:{PORT}", key), speed=None)
    with Session(engine) as db:
        while process_batch(db).claimed:
            db.commit()
        db.commit()
    engine.dispose()


def _score(db: Session, run_id: uuid.UUID) -> None:
    """Run the detectors on a replay run, as the worker does."""
    from app.modules.detection import model
    from app.modules.detection.pipeline import score_runs

    detectors = model.load()
    if detectors is None:
        sys.exit("The detector files in backend/models/ could not be loaded.")
    pending = {(MACHINE, run_id)}
    while pending:
        _, pending = score_runs(db, detectors, pending)
        db.commit()


def _made_up(run_id: uuid.UUID, start: datetime, tank: list[float], pumping: bool) -> list:
    """One event for each tank pressure, 10 s apart."""
    from app.modules.telemetry.contract import TelemetryEvent

    return [
        TelemetryEvent(
            schema_version=1,
            event_id=uuid.uuid4(),
            machine_id=MACHINE,
            source="replay:e2e",
            replay_run_id=run_id,
            event_time=start + timedelta(seconds=10 * i),
            readings={
                "tp2_bar": 8.95 if pumping else 0.0,
                "tp3_bar": bar,
                "h1_bar": 9.34,
                "dv_pressure_bar": -0.02,
                "reservoirs_bar": bar,
                "motor_current_a": (5.91 if i % 2 else 3.8) if pumping else 0.04,
                "oil_temperature_c": 63.4,
            },
            signals={
                "comp": not pumping,
                "dv_electric": pumping,
                "towers": True,
                "mpg": not pumping,
                "lps": False,
                "pressure_switch": True,
                "oil_level": False,
                "caudal_impulses": True,
            },
        )
        for i, bar in enumerate(tank)
    ]


def replay(app_url: str) -> None:
    """Send five minutes of pumping from 2020-02-01 00:00 UTC as a new replay run.
    web/e2e/machines.spec.ts checks the values of the last event."""
    start = datetime(2020, 2, 1, tzinfo=UTC)
    _send(app_url, _made_up(uuid.uuid4(), start, tank=[9.36] * 30, pumping=True))


def arrive(app_url: str, minutes: int, bar: float, missing: int = 0) -> None:
    """Send the next `minutes` of one replay run, which starts at 2020-02-01 06:00 UTC with 8 bar.

    The tank's pressure goes in a straight line to `bar`. The compressor pumps while it rises and
    rests while it falls. With `missing` that many minutes before them have no readings.
    web/e2e/stage.spec.ts watches the pages follow.
    """
    from app.modules.telemetry.models import Reading

    engine = create_engine(_e2e(app_url))
    with Session(engine) as db:
        before = db.scalars(
            select(Reading)
            .where(Reading.replay_run_id == ARRIVING_RUN)
            .order_by(Reading.event_time.desc())
            .limit(1)
        ).first()
        start = before.event_time if before else datetime(2020, 2, 1, 5, 59, 50, tzinfo=UTC)
        was = before.reservoirs_bar if before else 8.0
    engine.dispose()
    count = minutes * 6
    tank = [round(was + (bar - was) * (i + 1) / count, 3) for i in range(count)]
    next_time = start + timedelta(minutes=missing, seconds=10)
    _send(app_url, _made_up(ARRIVING_RUN, next_time, tank=tank, pumping=bar > was))


def quiet(owner_url: str) -> None:
    """Let every stored reading have arrived an hour ago, so that no replay run is receiving any.

    The pages look at the time of arrival to tell a machine that receives readings from one at
    rest. Without this a test would have to wait two minutes for the second.
    """
    earlier = "UPDATE readings SET ingested_at = ingested_at - interval '1 hour'"
    engine = create_engine(_e2e(owner_url))
    with engine.begin() as connection:
        connection.execute(text(earlier))
    engine.dispose()


def alerts(app_url: str) -> None:
    """Store two hours of readings in a new replay run from 2020-02-02 00:00 UTC and run the
    detectors on them, as the worker does.

    The compressor idles inside February's normal range, except that the oil reads 150 °C from
    00:15 to 00:35 and from 01:10 to 01:30. The real detection code turns these into alerts;
    web/e2e/triage.spec.ts checks the rule baseline's two (raised 00:30 and 01:25).
    """
    import app.modules.assets.models  # noqa: F401  (the readings' machines table)
    import app.modules.identity.models  # noqa: F401  (the alerts' users table)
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
                    machine_id=MACHINE,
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
        _score(db, run_id)
    engine.dispose()


def explained(owner_url: str, app_url: str) -> None:
    """Investigate the second alert of `alerts`, with document passages and with sentences the
    real model wrote (docs/ml/investigation-dev.json, -test.json). The readings of the half hour
    before the alert go, as if the machine had been off.

    The scripted model cannot stand in here: without Ollama there are no passages to cite.
    web/e2e/triage.spec.ts reads the page.
    """
    import app.modules.assets.models  # noqa: F401
    from app.modules.alerts.models import Alert
    from app.modules.identity.models import User
    from app.modules.investigations import collector
    from app.modules.investigations.models import Explanation, Investigation
    from app.modules.knowledge.embeddings import EmbeddingUnavailable
    from app.modules.knowledge.models import Document, Passage

    class NoEmbedder:
        model = "nomic-embed-text"

        def documents(self, texts: Sequence[str]) -> list[list[float]]:
            raise EmbeddingUnavailable("no Ollama in the browser tests")

        def query(self, text: str) -> list[float]:
            raise EmbeddingUnavailable("no Ollama in the browser tests")

    began = datetime(2020, 2, 2, 1, 10, tzinfo=UTC)
    engine = create_engine(_e2e(owner_url))
    with engine.begin() as connection:
        connection.execute(
            text("DELETE FROM readings WHERE event_time >= :since AND event_time < :began"),
            {"since": began - timedelta(minutes=30), "began": began},
        )
    engine.dispose()

    found_in = (
        ("DOC-02", "Signs in the data"),
        ("DOC-03", "Possible causes of high oil temperature"),
    )
    engine = create_engine(_e2e(app_url))
    with Session(engine) as db:
        alert = db.scalars(
            select(Alert).where(Alert.started_at == began, Alert.detector == "rule_baseline")
        ).one()
        package = collector.collect(db, alert, NoEmbedder())
        package.missing = []
        for i, (document_id, section) in enumerate(found_in, start=1):
            passage, document = db.execute(
                select(Passage, Document)
                .join(Document, Document.id == Passage.document_id)
                .where(Passage.document_id == document_id, Passage.section == section)
            ).one()
            package.passages.append(
                collector.Source(
                    id=f"P{i}",
                    text=passage.text,
                    passage_id=passage.id,
                    document_id=document_id,
                    title=document.title,
                    label=document.label,
                    section=section,
                    score=0.8,
                )
            )
        investigation = Investigation(
            alert_id=alert.id,
            machine_id=MACHINE,
            created_by=db.scalars(select(User.id).where(User.role == "admin")).first(),
            package=package.model_dump(),
        )
        db.add(investigation)
        db.flush()
        said = {
            "summary": [("Alert from the rule baseline.", ["A1"])],
            "hypotheses": [
                (
                    "Possible: The compressor is under load continuously, possibly due to a leak"
                    " or valve fault.",
                    ["P1"],
                ),
                (
                    "Possible causes: air leak, dirty or blocked oil cooler, low oil level or old"
                    " oil, hot day or poor airflow.",
                    ["P1", "P2"],
                ),
            ],
            "checks": [("Check the oil cooler for blockages or dirt.", ["P2"])],
            "missing": [("The reason for the high oil temperature.", ["P2"])],
        }
        db.add(
            Explanation(
                investigation_id=investigation.id,
                status="done",
                attempts=1,
                finished_at=datetime.now(UTC),
                model="e2e-real-words",
                prompt_version="v3",
                result={
                    part: [{"text": words, "evidence": ids} for words, ids in items]
                    for part, items in said.items()
                },
                dropped=[],
            )
        )
        db.commit()
    engine.dispose()


def leak(app_url: str) -> None:
    """Replay the demonstration's afternoon (15 July 2020, app/demo.py) at once, but only up to
    15:00, half an hour into the reported leak. web/e2e/widths.spec.ts looks at the pages then."""
    from app import demo
    from app.replayer import read_events

    run_id = uuid.uuid4()
    end = datetime(2020, 7, 15, 15, tzinfo=UTC)
    events = read_events(
        demo.EXCERPT, start=demo.PARTS[0].start, end=end, machine_id=MACHINE, run_id=run_id
    )
    _send(app_url, list(events))
    engine = create_engine(_e2e(app_url))
    with Session(engine) as db:
        _score(db, run_id)
    engine.dispose()


def main() -> None:
    action, *values = sys.argv[1:] or [""]
    settings = get_settings()
    if settings.migration_database_url is None:
        sys.exit("MIGRATION_DATABASE_URL is required (see .env.example).")
    owner_url = settings.migration_database_url.get_secret_value()
    if action == "serve":
        serve(owner_url, settings.database_url.get_secret_value())
    elif action == "replay":
        replay(settings.database_url.get_secret_value())
    elif action == "arrive" and len(values) in (2, 3):
        minutes, bar, *missing = values
        app_url = settings.database_url.get_secret_value()
        arrive(app_url, int(minutes), float(bar), *map(int, missing))
    elif action == "quiet":
        quiet(owner_url)
    elif action == "alerts":
        alerts(settings.database_url.get_secret_value())
    elif action == "explained":
        explained(owner_url, settings.database_url.get_secret_value())
    elif action == "leak":
        leak(settings.database_url.get_secret_value())
    elif action == "drop":
        _recreate(owner_url, create=False)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
