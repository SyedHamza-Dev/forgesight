"""Machines and their readings, limited to the machines the signed-in user may see."""

from datetime import datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Path, Query, Request
from pydantic import AwareDatetime, BaseModel

from app.modules.assets import service as assets
from app.modules.assets.models import Machine
from app.modules.audit import service as audit
from app.modules.identity.api import CurrentPrincipal, Database, Principal
from app.modules.identity.permissions import VIEW_ALL_MACHINES, allows
from app.modules.telemetry import queries
from app.modules.telemetry.models import Reading

router = APIRouter(prefix="/machines", tags=["machines"])

MAX_SPAN = timedelta(days=92)
MachineId = Annotated[str, Path(max_length=50)]


class MachineOut(BaseModel):
    id: str
    name: str
    last_received_at: datetime | None
    stale: bool


class LatestOut(BaseModel):
    machine_id: str
    replay_run_id: UUID
    event_time: datetime
    received_at: datetime
    stale: bool
    readings: dict[str, float]
    signals: dict[str, bool]


class StatsOut(BaseModel):
    min: float
    max: float
    avg: float


class BucketOut(BaseModel):
    time: datetime
    count: int
    readings: dict[str, StatsOut] | None
    signals: dict[str, float] | None  # share of the bucket's readings with the signal active


class SeriesOut(BaseModel):
    machine_id: str
    replay_run_id: UUID
    start: datetime
    end: datetime
    bucket_seconds: int
    buckets: list[BucketOut]


def _visible(db: Database, principal: Principal) -> list[Machine]:
    user = principal.user
    return assets.visible_machines(db, user_id=user.id, sees_all=allows(user, VIEW_ALL_MACHINES))


def _require_machine(db: Database, principal: Principal, request: Request, machine_id: str) -> None:
    """404 for a machine that is unknown or not the user's, so neither can be told apart."""
    if any(m.id == machine_id for m in _visible(db, principal)):
        return
    audit.record(
        db,
        actor_type="user",
        actor_id=str(principal.user.id),
        action="machine.view",
        outcome="denied",
        resource_type="machine",
        resource_id=machine_id,
        request_id=request.state.request_id,
    )
    db.commit()
    raise HTTPException(404, "Machine not found.")


@router.get("")
def list_machines(principal: CurrentPrincipal, db: Database) -> list[MachineOut]:
    result = []
    for machine in _visible(db, principal):
        newest = queries.last_received(db, machine.id)
        received = newest.ingested_at if newest else None
        result.append(
            MachineOut(
                id=machine.id,
                name=machine.name,
                last_received_at=received,
                stale=received is None or queries.is_stale(received),
            )
        )
    return result


def _latest_out(reading: Reading) -> LatestOut:
    return LatestOut(
        machine_id=reading.machine_id,
        replay_run_id=reading.replay_run_id,
        event_time=reading.event_time,
        received_at=reading.ingested_at,
        stale=queries.is_stale(reading.ingested_at),
        readings={name: getattr(reading, name) for name in queries.MEASUREMENTS},
        signals={name: getattr(reading, name) for name in queries.SIGNALS},
    )


@router.get("/{machine_id}/latest")
def latest(
    machine_id: MachineId, principal: CurrentPrincipal, request: Request, db: Database
) -> LatestOut | None:
    """The newest reading of the replay run to show, or null before any data arrives."""
    _require_machine(db, principal, request, machine_id)
    reading = queries.latest_reading(db, machine_id)
    return _latest_out(reading) if reading else None


@router.get("/{machine_id}/readings")
def readings(
    machine_id: MachineId,
    principal: CurrentPrincipal,
    request: Request,
    db: Database,
    after: AwareDatetime,
) -> list[LatestOut]:
    """What arrived after a dataset time, oldest first: a page that follows the machine asks for
    this every second. At most the newest 400, about an hour."""
    _require_machine(db, principal, request, machine_id)
    return [_latest_out(reading) for reading in queries.arrivals(db, machine_id, after)]


@router.get("/{machine_id}/series")
def series(
    machine_id: MachineId,
    principal: CurrentPrincipal,
    request: Request,
    db: Database,
    start: AwareDatetime | None = None,
    end: AwareDatetime | None = None,
    buckets: Annotated[int, Query(ge=10, le=1000)] = 300,
    hours: Annotated[int, Query(ge=1, le=MAX_SPAN.days * 24)] = 24,
    run: UUID | None = None,
) -> SeriesOut | None:
    """Min, max and average per time bucket, in dataset time, and the share of each bucket a
    signal was active; empty buckets mark gaps.

    Without start and end: the last `hours`. Without a run: the replay run to show. Null when
    there are no readings.
    """
    if start and end and end <= start:
        raise HTTPException(422, "end must be after start.")
    if start and end and end - start > MAX_SPAN:
        raise HTTPException(422, f"The range may be at most {MAX_SPAN.days} days.")
    if bool(start) != bool(end):
        raise HTTPException(422, "Give both start and end, or neither.")
    _require_machine(db, principal, request, machine_id)
    found = queries.series(
        db,
        machine_id,
        start=start,
        end=end,
        max_buckets=buckets,
        default_span=timedelta(hours=hours),
        run_id=run,
    )
    return SeriesOut.model_validate(found, from_attributes=True) if found else None
