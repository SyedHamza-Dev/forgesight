"""Explanation jobs, taken from Postgres by the worker (docs/plans/m5.md).

A job is claimed with FOR UPDATE SKIP LOCKED and committed as running before the model is asked,
so no lock is held during the minute or more the model needs. A job left running by a stopped
worker is taken again after STUCK_AFTER, at most MAX_ATTEMPTS times in all.
"""

import logging
import threading
from datetime import UTC, datetime, timedelta

from sqlalchemy import Engine, and_, or_, select, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.modules.investigations import explanation
from app.modules.investigations.collector import Package
from app.modules.investigations.llm import Explainer
from app.modules.investigations.models import Explanation, Investigation

logger = logging.getLogger("app.worker.explanations")

# Longer than one job can take: two answers of at most llm.TIMEOUT_SECONDS each.
STUCK_AFTER = timedelta(minutes=15)
MAX_ATTEMPTS = 2
INTERRUPTED = "The explanation was interrupted twice, so it was not written."


def _now() -> datetime:
    return datetime.now(UTC)


def claim(db: Session, explainer: Explainer, now: datetime) -> Explanation | None:
    """Mark the oldest waiting job as running and return it; the caller commits."""
    stuck = and_(Explanation.status == "running", Explanation.started_at < now - STUCK_AFTER)
    db.execute(
        update(Explanation)
        .where(stuck, Explanation.attempts >= MAX_ATTEMPTS)
        .values(status="failed", failure=INTERRUPTED, finished_at=now)
    )
    job = db.scalars(
        select(Explanation)
        .where(or_(Explanation.status == "pending", stuck))
        .order_by(Explanation.created_at, Explanation.investigation_id)
        .limit(1)
        .with_for_update(skip_locked=True)
    ).first()
    if job is None:
        return None
    job.status, job.started_at, job.attempts = "running", now, job.attempts + 1
    job.model, job.prompt_version = explainer.model, explanation.PROMPT_VERSION
    return job


def explain_next(engine: Engine, explainer: Explainer) -> bool:
    """Run one job. False when none was waiting."""
    with Session(engine) as db:
        job = claim(db, explainer, _now())
        if job is None:
            db.commit()
            return False
        investigation_id, attempt = job.investigation_id, job.attempts
        package = Package.model_validate(db.get(Investigation, investigation_id).package)
        db.commit()

    outcome = explanation.explain(package, explainer)

    with Session(engine) as db:
        job = db.get(Explanation, investigation_id, with_for_update=True)
        if job.status != "running" or job.attempts != attempt:
            return True  # taken over after it looked stuck; that run writes the result
        job.status, job.finished_at = outcome.status, _now()
        job.result, job.dropped, job.failure = outcome.sections, outcome.dropped, outcome.failure
        db.commit()
    logger.info(
        "Investigation %s explained: %s, %s items dropped",
        investigation_id,
        outcome.failure or outcome.status,
        len(outcome.dropped),
    )
    return True


def run(
    engine: Engine,
    stop: threading.Event,
    explainer: Explainer,
    *,
    idle_seconds: float = 2.0,
    retry_seconds: float = 5.0,
) -> None:
    """Run jobs until `stop` is set. A job in progress when it is set is finished first.
    Errors are logged and retried, so that this thread never stops silently; a job that keeps
    failing after its claim ends as interrupted (MAX_ATTEMPTS)."""
    while not stop.is_set():
        try:
            worked = explain_next(engine, explainer)
        except OperationalError:
            logger.exception("Database unavailable; retrying in %s s", retry_seconds)
            stop.wait(retry_seconds)
            continue
        except Exception:
            logger.exception("Explanation job failed; retrying in %s s", retry_seconds)
            stop.wait(retry_seconds)
            continue
        if not worked:
            stop.wait(idle_seconds)
