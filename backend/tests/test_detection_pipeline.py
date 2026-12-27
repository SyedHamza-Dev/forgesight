import threading
import uuid
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.modules.alerts.models import Alert
from app.modules.detection import model
from app.modules.detection.features import Row, window_features
from app.modules.detection.models import DetectionCursor, WindowScore
from app.modules.detection.pipeline import LOCK_KEY, score_run, score_runs
from app.modules.telemetry.models import Reading, WorkerHeartbeat
from app.worker import run
from tests.test_worker import wait_for

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]

T0 = datetime(2020, 2, 1, tzinfo=UTC)
MINUTE = timedelta(minutes=1)
MACHINE = "compressor-001"
DETECTORS = model.load()


@pytest.fixture
def app_engine(engines):
    return engines[1]


@pytest.fixture
def db(app_engine):
    with Session(app_engine) as session:
        yield session


def idle(t: datetime, oil: float = 60.0) -> dict:
    """An idle compressor reading inside February's normal envelope."""
    return {
        "event_time": t,
        "tp2_bar": 0.0,
        "tp3_bar": 9.0,
        "h1_bar": 9.0,
        "dv_pressure_bar": 0.0,
        "reservoirs_bar": 9.0,
        "motor_current_a": 0.04,
        "oil_temperature_c": oil,
        "comp": True,
        "dv_electric": False,
        "towers": True,
        "mpg": True,
        "lps": False,
        "pressure_switch": True,
        "oil_level": True,
        "caudal_impulses": True,
    }


def store(db, run_id, minutes: tuple[int, int], *, hot: tuple[int, int] = (0, 0)) -> None:
    """Readings every 10 s over [start, end) minutes; oil at 150 °C in the `hot` minutes."""
    rows = []
    for second in range(minutes[0] * 60, minutes[1] * 60, 10):
        t = T0 + timedelta(seconds=second)
        oil = 150.0 if hot[0] * 60 <= second < hot[1] * 60 else 60.0
        rows.append(
            Reading(
                machine_id=MACHINE,
                replay_run_id=run_id,
                event_id=uuid.uuid4(),
                source="test",
                **idle(t, oil),
            )
        )
    db.add_all(rows)
    db.commit()


def count(db, model_class) -> int:
    return db.scalar(select(func.count()).select_from(model_class))


def test_completed_windows_are_scored_once(db):
    run_id = uuid.uuid4()
    store(db, run_id, (0, 40))  # newest reading 39:50, so windows up to 25:00 are complete

    scored, behind = score_runs(db, DETECTORS, {(MACHINE, run_id)})
    db.commit()

    assert (scored, behind) == (6, set())
    starts = db.scalars(select(WindowScore.window_start).order_by(WindowScore.window_start)).all()
    assert starts == [T0 + 5 * i * MINUTE for i in range(6)]
    cursor = db.scalars(select(DetectionCursor)).one()
    assert cursor.last_window_start == T0 + 25 * MINUTE

    # The stored scores are the detectors' scores of the same rows.
    first = db.get(WindowScore, (MACHINE, run_id, "detectors-v1", T0))
    rows = [Row(**idle(T0 + timedelta(seconds=10 * i))) for i in range(30)]
    expected = DETECTORS.score(window_features(rows, rows))
    assert first.row_count == 30
    assert (first.rule_score, first.forest_score) == (
        expected["rule_baseline"],
        expected["isolation_forest"],
    )

    assert score_runs(db, DETECTORS, {(MACHINE, run_id)}) == (0, set())
    store(db, run_id, (40, 50))
    assert score_runs(db, DETECTORS, {(MACHINE, run_id)})[0] == 2
    db.commit()
    assert count(db, WindowScore) == 8


def test_alert_is_raised_kept_open_and_cleared_across_passes(db):
    run_id = uuid.uuid4()
    # Windows 3 to 6 (15 to 35 minutes) are hot; data runs to 75 minutes.
    store(db, run_id, (0, 75), hot=(15, 35))

    def rule_alerts():
        return db.scalars(select(Alert).where(Alert.detector == "rule_baseline")).all()

    assert score_run(db, DETECTORS, MACHINE, run_id, max_windows=5) == (5, True)
    assert rule_alerts() == []  # only two hot windows so far

    assert score_run(db, DETECTORS, MACHINE, run_id, max_windows=5) == (5, True)
    db.commit()
    (alert,) = rule_alerts()
    assert (alert.started_at, alert.raised_at, alert.ended_at, alert.cleared_at) == (
        T0 + 15 * MINUTE,
        T0 + 30 * MINUTE,
        T0 + 35 * MINUTE,
        None,
    )
    assert alert.threshold == DETECTORS.thresholds["rule_baseline"]

    assert score_run(db, DETECTORS, MACHINE, run_id, max_windows=5) == (3, False)
    db.commit()
    db.refresh(alert)
    # Cleared by the sixth calm window, 60 to 65 minutes.
    assert alert.cleared_at == T0 + 65 * MINUTE
    assert len(rule_alerts()) == 1
    assert alert.peak_score == max(s.rule_score for s in db.scalars(select(WindowScore)).all())


def test_rules_only_mode_stores_no_forest_score(db):
    run_id = uuid.uuid4()
    store(db, run_id, (0, 20))
    rules_only = replace(
        DETECTORS, forest=None, thresholds={"rule_baseline": DETECTORS.thresholds["rule_baseline"]}
    )
    assert rules_only.mode == "rules_only"

    assert score_run(db, rules_only, MACHINE, run_id) == (2, False)
    db.commit()

    assert db.scalars(select(WindowScore.forest_score)).all() == [None, None]


def test_scoring_is_skipped_while_another_worker_holds_the_lock(app_engine, db):
    run_id = uuid.uuid4()
    store(db, run_id, (0, 20))
    with Session(app_engine) as other:
        other.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": LOCK_KEY})
        assert score_runs(db, DETECTORS, {(MACHINE, run_id)}) == (0, {(MACHINE, run_id)})
        db.rollback()
    assert score_runs(db, DETECTORS, {(MACHINE, run_id)})[0] == 2


def test_worker_scores_readings_stored_before_it_started(app_engine, db):
    store(db, uuid.uuid4(), (0, 20))
    stop = threading.Event()
    worker = threading.Thread(
        target=run,
        args=(app_engine, stop),
        kwargs={"name": "test", "idle_seconds": 0.05, "detectors": DETECTORS},
    )
    worker.start()
    try:
        assert wait_for(lambda: count(db, WindowScore) == 2)
    finally:
        stop.set()
        worker.join(5)

    assert not worker.is_alive()
    assert db.scalars(select(WorkerHeartbeat.detail)).one() == "rules_and_isolation_forest"
