import threading
import time
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, insert, select, text
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import app
from app.modules.alerts.models import Alert
from app.modules.audit.models import AuditEntry
from app.modules.detection import model
from app.modules.detection.models import WindowScore
from app.modules.investigations import collector, explanation, jobs
from app.modules.investigations.llm import OllamaExplainer
from app.modules.investigations.models import Explanation, Investigation
from app.modules.knowledge import api as knowledge_api
from app.modules.knowledge import importer
from app.modules.knowledge import service as knowledge
from app.modules.telemetry.models import Reading
from app.modules.telemetry.queries import MEASUREMENTS, SIGNALS
from tests.knowledge_fakes import DownEmbedder, FakeEmbedder
from tests.test_alerts import assigned
from tests.test_explanations import ScriptedExplainer, answer
from tests.test_machines import add_readings
from tests.users import signed_in

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]

MACHINE = "compressor-001"
T0 = datetime(2020, 3, 6, 22, 0, tzinfo=UTC)
FIVE = timedelta(minutes=5)
DETECTORS = model.current()
YEARLY = "every year change the oil filter and replace the air intake filter"


@pytest.fixture
def db(engines, monkeypatch):
    _, app_engine = engines

    def test_db():
        with Session(app_engine) as session:
            yield session

    # The fake embedder's scores are word overlap, so its threshold is not the real one.
    monkeypatch.setitem(knowledge.THRESHOLDS, "fake-embed", 0.3)
    app.dependency_overrides[get_db] = test_db
    app.dependency_overrides[knowledge_api.get_embedder] = FakeEmbedder
    with Session(app_engine) as session:
        importer.import_documents(session, importer.parse_folder(importer.DEMO_DIR))
        importer.embed_passages(session, FakeEmbedder())
        session.commit()
        yield session
    app.dependency_overrides.clear()


@pytest.fixture
def run(db):
    """A replay run with readings, so it is the machine's latest."""
    run_id = uuid.uuid4()
    add_readings(db, run_id, [0])
    return run_id


def add_alert(
    db, run, *, start=T0, minutes=20, detector="rule_baseline", version="detectors-v1"
) -> int:
    alert = Alert(
        machine_id=MACHINE,
        replay_run_id=run,
        model_version=version,
        detector=detector,
        threshold=DETECTORS.thresholds[detector],
        started_at=start,
        raised_at=start + timedelta(minutes=15),
        ended_at=start + timedelta(minutes=minutes),
        cleared_at=None,
        peak_score=6.4,
    )
    db.add(alert)
    db.commit()
    return alert.id


def add_period(db, run, *, count, **values):
    """count readings every 10 s from T0; a value may be a function of the reading's index."""
    rows = []
    for i in range(count):
        row = {
            "machine_id": MACHINE,
            "replay_run_id": run,
            "event_time": T0 + timedelta(seconds=10 * i),
            "event_id": uuid.uuid4(),
            "source": "test",
            **{name: 9.0 for name in MEASUREMENTS},
            **{name: False for name in SIGNALS},
        }
        row.update({k: v(i) if callable(v) else v for k, v in values.items()})
        rows.append(row)
    db.execute(insert(Reading), rows)
    db.commit()


def add_windows(db, run, hot_feature):
    """Four windows over the alert; the second scores highest and has one feature too high."""
    for i in range(4):
        features = dict(DETECTORS.medians)
        if i == 1:
            features[hot_feature] = DETECTORS.limits[hot_feature].high + 10
        db.add(
            WindowScore(
                machine_id=MACHINE,
                replay_run_id=run,
                model_version="detectors-v1",
                window_start=T0 + i * FIVE,
                row_count=30,
                features=features,
                rule_score=6.4 if i == 1 else 0.1,
                forest_score=0.7,
            )
        )
    db.commit()


def start(client, alert_id):
    return client.post("/investigations", json={"alert_id": alert_id})


def entries(db, action):
    query = select(AuditEntry).where(AuditEntry.action == action).order_by(AuditEntry.id)
    return db.scalars(query).all()


def stored(db):
    return db.scalar(select(func.count()).select_from(Investigation))


def test_engineer_starts_an_investigation_with_numbered_evidence(db, run):
    alert_id = add_alert(db, run)
    # Hot and under load the whole time; reservoir pressure normal; oil keeps changing.
    add_period(
        db,
        run,
        count=120,
        oil_temperature_c=lambda i: 90.0 + i / 100,
        motor_current_a=5.9,
        dv_electric=True,
    )
    add_windows(db, run, "oil_temperature_max")
    add_alert(db, run, start=T0 - timedelta(days=2), detector="isolation_forest")
    add_alert(db, run, start=T0 - timedelta(days=8))  # older than a week
    add_alert(db, run, start=T0 + timedelta(hours=1))  # later
    add_alert(db, uuid.uuid4(), start=T0 - timedelta(days=1))  # another replay run
    client, user_id = assigned(db, "engineer")

    response = start(client, alert_id)

    assert response.status_code == 201, response.text
    body = response.json()
    assert (body["alert_id"], body["machine_id"], body["created_by"]) == (
        alert_id,
        MACHINE,
        "engineer",
    )
    package = body["package"]
    assert package["alert"] == {
        "id": "A1",
        "text": "Alert from the rule baseline (a score from fixed rules on the readings),"
        " raised 2020-03-06 22:15 UTC (dataset time). High windows from 2020-03-06 22:00 UTC"
        f" to 2020-03-06 22:20 UTC, 20 minutes. Peak score 6.400, threshold"
        f" {DETECTORS.thresholds['rule_baseline']:.3f}.",
    }
    facts = package["facts"]
    assert [(f["id"], f["outside_february"]) for f in facts] == [
        ("F1", True),
        ("F2", True),
        ("F3", False),
        ("F4", False),
        ("F5", False),
    ]
    assert facts[0]["text"].startswith("Under load 100% of the time during the alert;")
    assert facts[1]["text"].startswith("Highest oil temperature 91.2 °C;")
    assert facts[4]["text"].endswith("outside February's range: oil_temperature_max.")
    assert package["history"] == [
        {
            "id": "H1",
            "text": "Earlier alert from the isolation forest, raised 2020-03-04 22:15 UTC,"
            " 20 minutes.",
        }
    ]
    assert package["data_quality"] == [
        {
            "id": "Q1",
            "text": "Readings stored for 100% of the alert period (one reading about every"
            " 10 s expected).",
            "problem": False,
        },
        {
            "id": "Q2",
            "text": "Longest stretch with every analog value unchanged: 0 minutes.",
            "problem": False,
        },
    ]
    assert package["search"] == {
        "model": "fake-embed",
        "threshold": 0.3,
        "questions": [
            collector.QUESTIONS["long loading"],
            collector.QUESTIONS["high oil temperature"],
        ],
    }
    passages = package["passages"]
    assert [p["id"] for p in passages] == [f"P{i}" for i in range(1, len(passages) + 1)]
    assert 1 <= len(passages) <= 4
    assert all(p["score"] >= 0.3 for p in passages)
    assert "DOC-03" in {p["document_id"] for p in passages}
    assert package["required"] == ["A1", "F1", "F2"]
    assert package["missing"] == []

    assert client.get(f"/investigations/{body['id']}").json() == body
    (entry,) = entries(db, "investigation.start")
    assert (entry.outcome, entry.actor_id, entry.resource_id) == (
        "allowed",
        str(user_id),
        str(body["id"]),
    )


def test_operators_open_investigations_of_their_machines_but_cannot_start_one(db, run):
    alert_id = add_alert(db, run)
    admin, _ = signed_in(db, "admin")  # sees every machine without an assignment
    investigation_id = start(admin, alert_id).json()["id"]
    operator, _ = assigned(db, "operator")
    stranger, stranger_id = signed_in(db, "operator", "stranger")

    assert operator.get(f"/investigations/{investigation_id}").status_code == 200
    assert start(operator, alert_id).status_code == 403
    (refused,) = entries(db, "permission.check")
    assert (refused.outcome, refused.resource_id) == ("denied", "investigations.start")

    for unseen in (investigation_id, 999999):
        response = stranger.get(f"/investigations/{unseen}")
        assert (response.status_code, response.json()["detail"]) == (
            404,
            "Investigation not found.",
        )
    denied = entries(db, "investigation.view")
    assert [(e.outcome, e.actor_id, e.resource_id) for e in denied] == [
        ("denied", str(stranger_id), str(investigation_id)),
        ("denied", str(stranger_id), "999999"),
    ]
    assert stored(db) == 1


def test_an_engineer_cannot_investigate_an_alert_they_may_not_see(db, run):
    alert_id = add_alert(db, run)
    engineer, user_id = signed_in(db, "engineer")  # no machine assigned

    for unseen in (alert_id, 999999):
        response = start(engineer, unseen)
        assert (response.status_code, response.json()["detail"]) == (404, "Alert not found.")
    assert [(e.outcome, e.resource_id) for e in entries(db, "alert.view")] == [
        ("denied", str(alert_id)),
        ("denied", "999999"),
    ]
    assert stored(db) == 0


def test_restricted_documents_never_enter_the_package(db, run, monkeypatch):
    # Engineers find DOC-07 with this question in /knowledge/search (test_knowledge_api).
    monkeypatch.setattr(collector, "GENERAL_QUESTION", YEARLY)
    alert_id = add_alert(db, run)
    client, _ = assigned(db, "engineer")

    package = start(client, alert_id).json()["package"]

    assert package["search"]["questions"] == [YEARLY]
    assert package["passages"]
    assert "DOC-07" not in {p["document_id"] for p in package["passages"]}


def test_missing_evidence_is_listed(db, run):
    app.dependency_overrides[knowledge_api.get_embedder] = DownEmbedder
    old_run = uuid.uuid4()
    alert_id = add_alert(db, old_run)  # no readings, no window scores
    client, _ = assigned(db, "engineer")

    package = start(client, alert_id).json()["package"]

    assert package["facts"] == []
    assert [(q["id"], q["problem"]) for q in package["data_quality"]] == [
        ("Q1", True),
        ("Q2", False),
    ]
    assert package["data_quality"][0]["text"].startswith("Readings stored for 0% ")
    assert (package["passages"], package["search"]) == ([], None)
    assert package["required"] == ["A1", "Q1"]
    assert package["missing"] == [
        "No readings of the alert period are stored, so nothing was measured.",
        "Readings are missing for part of the alert period (Q1).",
        "The alert comes from an earlier replay run; the evidence uses that run's readings only.",
        collector.SEARCH_UNAVAILABLE,
    ]


def test_frozen_readings_another_model_and_no_close_passage(db, run, monkeypatch):
    # Hashed words collide in the fake's 64 dimensions, so a line no passage reaches is set.
    monkeypatch.setitem(knowledge.THRESHOLDS, "fake-embed", 0.99)
    alert_id = add_alert(db, run, minutes=40, version="detectors-v0")
    add_period(db, run, count=240)  # every value the same for 40 minutes
    client, _ = assigned(db, "engineer")

    package = start(client, alert_id).json()["package"]

    assert [f["text"] for f in package["facts"]] == [
        "Under load 0% of the time during the alert.",
        "Highest oil temperature 9.0 °C.",
        "Lowest reservoir pressure 9.00 bar.",
        "Motor running (current at or above the off level) 100% of the time during the alert.",
    ]
    assert not any(f["outside_february"] for f in package["facts"])
    assert package["data_quality"][1] == {
        "id": "Q2",
        "text": "Longest stretch with every analog value unchanged: 40 minutes.",
        "problem": True,
    }
    assert package["required"] == ["A1", "Q2"]
    assert package["passages"] == []
    assert package["search"]["questions"] == [collector.GENERAL_QUESTION]
    assert package["missing"] == [
        "February's reference values for model detectors-v0 are not loaded, so the facts are"
        " not compared with February.",
        "Every analog value stayed unchanged for 40 minutes (Q2), so the readings may not"
        " reflect the machine.",
        "No document passage was close enough to the search questions to count as evidence,"
        " so no check can cite a document.",
    ]


def test_a_stored_package_cannot_be_changed_by_the_application(db, run):
    alert_id = add_alert(db, run)
    admin, _ = signed_in(db, "admin")
    assert start(admin, alert_id).status_code == 201

    for statement in ("UPDATE investigations SET package = '{}'", "DELETE FROM investigations"):
        with pytest.raises(ProgrammingError, match="permission denied"):
            db.execute(text(statement))
        db.rollback()


def test_starting_needs_the_csrf_header_and_a_valid_alert_id(db, run):
    alert_id = add_alert(db, run)
    client, _ = assigned(db, "engineer")

    assert client.post("/investigations", json={"alert_id": 0}).status_code == 422
    del client.headers["X-CSRF-Token"]
    assert start(client, alert_id).status_code == 403
    assert stored(db) == 0


def test_signed_out_callers_are_refused(db):
    client = TestClient(app, base_url="https://testserver")

    assert start(client, 1).status_code == 401
    assert client.get("/investigations/1").status_code == 401


def started(db, run, *, name="admin", minutes=0):
    """An investigation started by a new admin; returns (client, investigation id)."""
    client, _ = signed_in(db, "admin", name)
    response = start(client, add_alert(db, run, start=T0 + timedelta(minutes=minutes)))
    assert response.status_code == 201, response.text
    return client, response.json()["id"]


def set_job(db, investigation_id, **values):
    job = db.get(Explanation, investigation_id)
    for name, value in values.items():
        setattr(job, name, value)
    db.commit()


def test_the_worker_writes_the_checked_explanation(db, engines, run):
    client, investigation_id = started(db, run)
    waiting = client.get(f"/investigations/{investigation_id}").json()["explanation"]
    assert waiting == {
        "status": "pending",
        "model": None,
        "prompt_version": None,
        "finished_at": None,
        "summary": [],
        "hypotheses": [],
        "checks": [],
        "missing": [],
        "dropped": 0,
        "failure": None,
    }
    good = {"text": "The alert's readings are missing.", "evidence": ["A1", "Q1"]}
    check = {"text": "The steps in the document could be followed.", "evidence": ["P1"]}
    unknown = {"text": "The motor may be worn.", "evidence": ["F7"]}
    explainer = ScriptedExplainer(answer(summary=[good], hypotheses=[unknown], checks=[check]))

    assert jobs.explain_next(engines[1], explainer) is True
    assert jobs.explain_next(engines[1], explainer) is False  # nothing left

    written = client.get(f"/investigations/{investigation_id}").json()["explanation"]
    assert (written["status"], written["model"], written["prompt_version"]) == (
        "done",
        "fake-llm",
        explanation.PROMPT_VERSION,
    )
    assert (written["summary"], written["hypotheses"], written["checks"]) == ([good], [], [check])
    assert (written["dropped"], written["failure"]) == (1, None)
    assert written["finished_at"] is not None
    db.expire_all()
    assert db.get(Explanation, investigation_id).dropped[0]["reason"] == (
        "cites an ID that is not in the package"
    )


def test_without_ollama_the_investigation_keeps_its_evidence(db, engines, run):
    client, investigation_id = started(db, run)

    assert jobs.explain_next(engines[1], OllamaExplainer(url="http://127.0.0.1:9")) is True

    body = client.get(f"/investigations/{investigation_id}").json()
    assert (body["explanation"]["status"], body["explanation"]["failure"]) == (
        "failed",
        explanation.UNAVAILABLE,
    )
    assert body["package"]["alert"]["id"] == "A1"


def test_a_job_left_running_is_taken_again_once(db, engines, run):
    _, first = started(db, run)
    _, second = started(db, run, name="admin2", minutes=30)
    long_ago = datetime.now(UTC) - jobs.STUCK_AFTER - timedelta(minutes=1)
    set_job(db, first, status="running", started_at=datetime.now(UTC), attempts=1)
    set_job(db, second, status="running", started_at=long_ago, attempts=1)
    explainer = ScriptedExplainer(answer(summary=[{"text": "An alert.", "evidence": ["A1"]}]))

    assert jobs.explain_next(engines[1], explainer) is True  # the stuck one, not the recent one
    assert jobs.explain_next(engines[1], explainer) is False
    db.expire_all()
    assert (db.get(Explanation, second).status, db.get(Explanation, second).attempts) == (
        "done",
        2,
    )
    assert db.get(Explanation, first).status == "running"

    set_job(db, first, started_at=long_ago, attempts=jobs.MAX_ATTEMPTS)
    assert jobs.explain_next(engines[1], explainer) is False
    db.expire_all()
    given_up = db.get(Explanation, first)
    assert (given_up.status, given_up.failure) == ("failed", jobs.INTERRUPTED)


def test_two_workers_never_take_the_same_job(db, engines, run):
    started(db, run)
    explainer = ScriptedExplainer()
    with Session(engines[1]) as one, Session(engines[1]) as other:
        assert jobs.claim(one, explainer, datetime.now(UTC)) is not None
        assert jobs.claim(other, explainer, datetime.now(UTC)) is None
        one.rollback()
        assert jobs.claim(other, explainer, datetime.now(UTC)) is not None
        other.rollback()


def test_the_worker_thread_runs_jobs_until_stopped(db, engines, run):
    client, investigation_id = started(db, run)
    explainer = ScriptedExplainer(answer(summary=[{"text": "An alert.", "evidence": ["A1"]}]))
    stop = threading.Event()
    thread = threading.Thread(
        target=jobs.run, args=(engines[1], stop, explainer), kwargs={"idle_seconds": 0.05}
    )
    thread.start()
    try:
        deadline = time.monotonic() + 10
        status = "pending"
        while status != "done" and time.monotonic() < deadline:
            time.sleep(0.05)
            status = client.get(f"/investigations/{investigation_id}").json()["explanation"]
            status = status["status"]
    finally:
        stop.set()
        thread.join(timeout=5)
    assert status == "done"
    assert not thread.is_alive()


def test_the_worker_thread_survives_an_error(db, engines, run, caplog):
    class Broken:
        model = "broken"

        def answer(self, messages, schema):
            raise RuntimeError("bug")

    started(db, run)
    stop = threading.Event()
    thread = threading.Thread(
        target=jobs.run,
        args=(engines[1], stop, Broken()),
        kwargs={"idle_seconds": 0.05, "retry_seconds": 0.05},
    )
    thread.start()
    try:
        deadline = time.monotonic() + 10
        while "Explanation job failed" not in caplog.text and time.monotonic() < deadline:
            time.sleep(0.05)
        assert thread.is_alive()
    finally:
        stop.set()
        thread.join(timeout=5)
    assert "Explanation job failed" in caplog.text


def test_an_alert_lists_its_investigations_newest_first(db, run):
    alert_id = add_alert(db, run)
    client, _ = assigned(db, "engineer")
    first = start(client, alert_id).json()["id"]
    second = start(client, alert_id).json()["id"]

    listed = client.get("/investigations", params={"alert_id": alert_id}).json()

    assert [(i["id"], i["created_by"], i["explanation_status"]) for i in listed] == [
        (second, "engineer", "pending"),
        (first, "engineer", "pending"),
    ]
    stranger, _ = signed_in(db, "operator", "stranger")
    response = stranger.get("/investigations", params={"alert_id": alert_id})
    assert (response.status_code, response.json()["detail"]) == (404, "Alert not found.")
    assert client.get("/investigations").status_code == 422


def test_without_embedded_passages_the_package_says_so(db, run, monkeypatch):
    monkeypatch.setitem(knowledge.THRESHOLDS, "other-embed", 0.3)
    app.dependency_overrides[knowledge_api.get_embedder] = lambda: FakeEmbedder("other-embed")
    alert_id = add_alert(db, run)
    client, _ = assigned(db, "engineer")

    package = start(client, alert_id).json()["package"]

    assert (package["passages"], package["search"]) == ([], None)
    assert collector.NOT_EMBEDDED in package["missing"]
