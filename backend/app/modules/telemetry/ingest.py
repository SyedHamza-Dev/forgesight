"""Validate a batch of events; publish the valid ones, keep the rest with a reason."""

import json
from dataclasses import dataclass
from typing import Any

from pydantic import ValidationError
from sqlalchemy import insert
from sqlalchemy.orm import Session

from app.modules.assets import service as assets
from app.modules.telemetry.contract import TelemetryEvent
from app.modules.telemetry.models import RejectedEvent
from app.modules.telemetry.publisher import EventPublisher

MAX_EVENTS_PER_REQUEST = 1000
MAX_STORED_PAYLOAD = 10_000  # characters kept of a rejected event


@dataclass
class Rejection:
    index: int
    reason: str


def validation_reason(error: ValidationError) -> str:
    # Field paths and messages only: the submitted values stay in the stored payload.
    parts = [
        f"{'.'.join(str(p) for p in e['loc']) or 'event'}: {e['msg']}" for e in error.errors()[:3]
    ]
    return "; ".join(parts)[:500]


def ingest(
    db: Session, raw_events: list[Any], *, credential_id: int, publisher: EventPublisher
) -> tuple[int, list[Rejection]]:
    """Return (accepted count, rejections). The caller commits."""
    known_machines = {m.id for m in assets.list_machines(db)}
    valid: list[TelemetryEvent] = []
    rejections: list[Rejection] = []
    for index, raw in enumerate(raw_events):
        try:
            event = TelemetryEvent.model_validate(raw)
        except ValidationError as error:
            rejections.append(Rejection(index, validation_reason(error)))
            continue
        if event.machine_id not in known_machines:
            rejections.append(Rejection(index, "machine_id: unknown machine"))
            continue
        valid.append(event)

    if rejections:
        rows = [
            {
                "credential_id": credential_id,
                "payload": json.dumps(raw_events[r.index])[:MAX_STORED_PAYLOAD],
                "reason": r.reason,
            }
            for r in rejections
        ]
        db.execute(insert(RejectedEvent), rows)
    publisher.publish(valid, credential_id=credential_id)
    return len(valid), rejections
