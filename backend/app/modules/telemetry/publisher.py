"""Where validated events go next (ADR-0003). A Postgres inbox; no broker (ADR-0014)."""

from collections.abc import Sequence
from typing import Protocol

from sqlalchemy import insert
from sqlalchemy.orm import Session

from app.modules.telemetry.contract import TelemetryEvent
from app.modules.telemetry.models import InboxEvent


class EventPublisher(Protocol):
    def publish(self, events: Sequence[TelemetryEvent], *, credential_id: int) -> None: ...


class InboxPublisher:
    """Writes events to telemetry_inbox in the caller's transaction. The caller commits."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def publish(self, events: Sequence[TelemetryEvent], *, credential_id: int) -> None:
        if not events:
            return
        rows = [
            {"credential_id": credential_id, "payload": event.model_dump(mode="json")}
            for event in events
        ]
        self._db.execute(insert(InboxEvent), rows)
