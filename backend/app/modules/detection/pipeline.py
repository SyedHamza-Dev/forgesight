"""Score completed windows of stored readings and keep alerts up to date (M3 step 3.4).

Runs in the worker after each batch. Features, scores and alert rules are the same code the
offline evaluation used (docs/ml/evaluation-protocol.md).
"""

from collections.abc import Iterable
from datetime import datetime
from uuid import UUID

from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.modules.alerts.models import Alert
from app.modules.detection.features import (
    CONTEXT,
    WINDOW,
    Row,
    window_features,
    window_start,
    windows,
)
from app.modules.detection.model import ISOLATION_FOREST, RULE_BASELINE, Detectors
from app.modules.detection.models import DetectionCursor, WindowScore
from app.modules.detection.scoring import Alert as Found
from app.modules.detection.scoring import AlertTracker
from app.modules.telemetry.models import Reading

# Only one worker scores at a time; the others skip detection for that pass.
LOCK_KEY = 3_004_001
MAX_WINDOWS = 288  # one day of windows per run and pass, to bound memory
ROW_COLUMNS = [getattr(Reading, name) for name in Row._fields]

Run = tuple[str, UUID]


def all_runs(db: Session) -> set[Run]:
    """Every (machine, replay run) with readings, to catch up after a restart."""
    rows = db.execute(select(Reading.machine_id, Reading.replay_run_id).distinct()).all()
    return {(machine_id, run_id) for machine_id, run_id in rows}


def score_runs(db: Session, detectors: Detectors, runs: Iterable[Run]) -> tuple[int, set[Run]]:
    """Score completed windows of each run. Return (windows scored, runs with more to score).
    The caller commits. Returns (0, runs) unchanged if another worker is scoring."""
    runs = set(runs)
    if not db.scalar(text("SELECT pg_try_advisory_xact_lock(:key)"), {"key": LOCK_KEY}):
        return 0, runs
    scored, behind = 0, set()
    for run in sorted(runs):
        count, more = score_run(db, detectors, *run)
        scored += count
        if more:
            behind.add(run)
    return scored, behind


def score_run(
    db: Session,
    detectors: Detectors,
    machine_id: str,
    run_id: UUID,
    max_windows: int = MAX_WINDOWS,
) -> tuple[int, bool]:
    """Score up to `max_windows` completed windows of one run. Return (windows scored,
    whether completed windows remain).

    A window is complete once the run's newest reading is at least one window past its end.
    """
    run = (Reading.machine_id == machine_id, Reading.replay_run_id == run_id)
    newest = db.scalar(select(func.max(Reading.event_time)).where(*run))
    if newest is None:
        return 0, False
    last_complete = window_start(newest) - 2 * WINDOW

    cursor = db.get(DetectionCursor, (machine_id, run_id, detectors.version))
    if cursor is None:
        oldest = db.scalar(select(func.min(Reading.event_time)).where(*run))
        first = window_start(oldest)
    else:
        first = cursor.last_window_start + WINDOW
    if first > last_complete:
        return 0, False
    last = min(last_complete, first + (max_windows - 1) * WINDOW)

    states = cursor.state if cursor else {}
    trackers = {
        name: AlertTracker(threshold, states.get(name))
        for name, threshold in detectors.thresholds.items()
    }
    rows = (
        Row(*values)
        for values in db.execute(
            select(*ROW_COLUMNS)
            .where(*run, Reading.event_time >= first - CONTEXT, Reading.event_time < last + WINDOW)
            .order_by(Reading.event_time)
        )
    )
    scored = 0
    for start, window, context in windows(rows):
        if start < first:
            continue
        features = window_features(window, context)
        if not features:
            continue  # unobserved
        scores = detectors.score(features)
        db.add(
            WindowScore(
                machine_id=machine_id,
                replay_run_id=run_id,
                model_version=detectors.version,
                window_start=start,
                row_count=len(window),
                features=features,
                rule_score=scores[RULE_BASELINE],
                forest_score=scores.get(ISOLATION_FOREST),
            )
        )
        scored += 1
        for name, tracker in trackers.items():
            for found in tracker.add(start, scores[name]):
                _save_alert(db, detectors, machine_id, run_id, name, found, start + WINDOW)

    for name, tracker in trackers.items():
        if tracker.open is not None:
            _save_alert(db, detectors, machine_id, run_id, name, tracker.open, None)
    state = {name: tracker.state() for name, tracker in trackers.items()}
    if cursor is None:
        db.add(
            DetectionCursor(
                machine_id=machine_id,
                replay_run_id=run_id,
                model_version=detectors.version,
                last_window_start=last,
                state=state,
            )
        )
    else:
        cursor.last_window_start, cursor.state = last, state
    db.flush()
    return scored, last < last_complete


def _save_alert(
    db: Session,
    detectors: Detectors,
    machine_id: str,
    run_id: UUID,
    detector: str,
    found: Found,
    cleared_at: datetime | None,
) -> None:
    """Insert the alert, or update the one already stored for the same start."""
    values = {
        "machine_id": machine_id,
        "replay_run_id": run_id,
        "model_version": detectors.version,
        "detector": detector,
        "threshold": detectors.thresholds[detector],
        "started_at": found.start,
        "raised_at": found.raised_at,
        "ended_at": found.end,
        "cleared_at": cleared_at,
        "peak_score": found.peak,
    }
    statement = pg_insert(Alert).values(**values)
    db.execute(
        statement.on_conflict_do_update(
            constraint="alerts_window_key",
            set_={
                "ended_at": statement.excluded.ended_at,
                "cleared_at": statement.excluded.cleared_at,
                "peak_score": statement.excluded.peak_score,
            },
        )
    )
