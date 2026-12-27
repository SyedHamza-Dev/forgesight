"""Move events from the inbox into readings, one batch per transaction (ADR-0003)."""

import json
import logging
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID

from pydantic import ValidationError
from sqlalchemy import delete, func, insert, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import DataError, IntegrityError
from sqlalchemy.orm import Session

from app.modules.telemetry.contract import TelemetryEvent
from app.modules.telemetry.ingest import MAX_STORED_PAYLOAD, validation_reason
from app.modules.telemetry.models import InboxEvent, Reading, RejectedEvent, WorkerHeartbeat

logger = logging.getLogger(__name__)

BATCH_SIZE = 500
# One insert carries 20 parameters per reading, and Postgres accepts at most 65,535 per query.
MAX_BATCH_SIZE = 3000
MAX_ATTEMPTS = 3

# Problems that belong to one event. Anything else, such as a lost database connection,
# is raised so the whole batch rolls back and is tried again later.
EventError = (ValidationError, IntegrityError, DataError)


@dataclass
class BatchOutcome:
    claimed: int = 0
    stored: int = 0
    duplicates: int = 0
    failed: int = 0
    set_aside: int = 0
    # (machine id, replay run id) of the new readings, for detection
    runs: set[tuple[str, UUID]] = field(default_factory=set)


def _to_row(payload: dict[str, Any]) -> dict[str, Any]:
    # Validate again: the inbox may hold events written under an older contract.
    event = TelemetryEvent.model_validate(payload)
    return {
        "machine_id": event.machine_id,
        "replay_run_id": event.replay_run_id,
        "event_time": event.event_time,
        "event_id": event.event_id,
        "source": event.source,
        **event.readings.model_dump(),
        **event.signals.model_dump(),
    }


def _store(db: Session, payloads: Sequence[dict[str, Any]], outcome: BatchOutcome) -> None:
    """Insert readings, skipping ones already stored, and count the new ones."""
    statement = (
        pg_insert(Reading)
        .values([_to_row(p) for p in payloads])
        .on_conflict_do_nothing(index_elements=["machine_id", "replay_run_id", "event_time"])
        .returning(Reading.machine_id, Reading.replay_run_id)
    )
    new = db.execute(statement).all()
    outcome.stored += len(new)
    outcome.runs.update((machine_id, run_id) for machine_id, run_id in new)


def _describe(error: Exception) -> str:
    if isinstance(error, ValidationError):
        return validation_reason(error)
    # The database message without the SQL statement and parameters.
    return str(getattr(error, "orig", error)).splitlines()[0][:500]


def _record_failure(db: Session, row: InboxEvent, error: Exception, outcome: BatchOutcome) -> None:
    row.attempts += 1
    row.last_error = _describe(error)
    if row.attempts < MAX_ATTEMPTS:
        outcome.failed += 1
        return
    db.execute(
        insert(RejectedEvent).values(
            credential_id=row.credential_id,
            payload=json.dumps(row.payload)[:MAX_STORED_PAYLOAD],
            reason=f"worker: {row.last_error}"[:500],
        )
    )
    db.delete(row)
    outcome.set_aside += 1
    logger.warning("Inbox event %s set aside after %s attempts", row.id, row.attempts)


def process_batch(db: Session, limit: int = BATCH_SIZE) -> BatchOutcome:
    """Claim up to `limit` inbox events and store them. The caller commits.

    SKIP LOCKED lets several workers run at once without taking the same events.
    If the transaction is never committed, every claimed event stays in the inbox.
    """
    if not 1 <= limit <= MAX_BATCH_SIZE:
        raise ValueError(f"limit must be between 1 and {MAX_BATCH_SIZE}")
    rows = db.scalars(
        select(InboxEvent).order_by(InboxEvent.id).limit(limit).with_for_update(skip_locked=True)
    ).all()
    outcome = BatchOutcome(claimed=len(rows))
    if not rows:
        return outcome

    done: list[int] = []
    try:
        with db.begin_nested():
            _store(db, [r.payload for r in rows], outcome)
        done = [r.id for r in rows]
    except EventError:
        # At least one event is bad: store them one by one to find it.
        outcome.stored, outcome.runs = 0, set()
        for row in rows:
            try:
                with db.begin_nested():
                    _store(db, [row.payload], outcome)
                done.append(row.id)
            except EventError as error:
                _record_failure(db, row, error, outcome)

    outcome.duplicates = len(done) - outcome.stored
    if done:
        db.execute(delete(InboxEvent).where(InboxEvent.id.in_(done)))
    return outcome


def record_heartbeat(db: Session, name: str, processed: int, detail: str | None = None) -> None:
    """Note that worker `name` ran, and its detection mode. The caller commits."""
    statement = pg_insert(WorkerHeartbeat).values(
        name=name,
        last_run_at=func.now(),
        last_batch=processed,
        total_processed=processed,
        detail=detail,
    )
    db.execute(
        statement.on_conflict_do_update(
            index_elements=["name"],
            set_={
                "last_run_at": func.now(),
                "last_batch": processed,
                "total_processed": WorkerHeartbeat.total_processed + processed,
                "detail": detail,
            },
        )
    )
