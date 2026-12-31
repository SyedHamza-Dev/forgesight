"""Alerts of the machines the signed-in user may see."""

from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Path, Query, Request
from pydantic import BaseModel, Field

from app.modules.alerts import service
from app.modules.alerts.models import Alert
from app.modules.detection.api import FebruaryOut
from app.modules.identity.api import CurrentPrincipal, Database

router = APIRouter(prefix="/alerts", tags=["alerts"])

AlertId = Annotated[int, Path(ge=1, le=2**63 - 1)]
Status = Literal["new", "acknowledged", "resolved"]
Outcome = Literal["fault_found", "no_fault_found", "inconclusive"]


class AlertOut(BaseModel):
    id: int
    machine_id: str
    replay_run_id: UUID
    model_version: str
    detector: str
    threshold: float
    # Dataset times
    started_at: datetime
    raised_at: datetime
    ended_at: datetime
    cleared_at: datetime | None
    active: bool  # not cleared yet
    peak_score: float
    status: Status
    # What was outside February's range; null when the model's limits are unavailable.
    unusual: list[Literal["load", "oil", "tank"]] | None


class ReviewOut(BaseModel):
    acknowledged_at: datetime | None
    acknowledged_by: str | None  # display name
    resolved_at: datetime | None
    resolved_by: str | None
    outcome: Outcome | None
    note: str | None


class WindowOut(BaseModel):
    window_start: datetime
    rule_score: float
    forest_score: float | None


class OutsideOut(BaseModel):
    feature: str
    value: float
    low: float
    high: float


class PeakOut(BaseModel):
    window_start: datetime
    features: dict[str, float | None]
    # Features outside February's normal envelope; null when the model's limits are unavailable.
    outside_envelope: list[OutsideOut] | None


class SilenceOut(BaseModel):
    start: datetime
    end: datetime


class FactsOut(BaseModel):
    """Measured over the alert, from its first to its last high window."""

    readings: int
    load_share: float
    motor_on_share: float
    oil_max_c: float
    reservoirs_min_bar: float
    # Ten minutes or more without readings that led up to the alert, such as a machine that was off.
    silence_before: SilenceOut | None
    # February's reference values from the model; null when they are unavailable.
    february: FebruaryOut | None


class AlertDetail(AlertOut):
    review: ReviewOut
    thresholds: dict[str, float]
    windows: list[WindowOut]
    peak_window: PeakOut | None
    # Null when no readings of the alert's period are stored.
    facts: FactsOut | None


class Resolution(BaseModel):
    outcome: Outcome
    note: str = Field(min_length=1, max_length=2000)


def _actor(principal: CurrentPrincipal, request: Request) -> service.Actor:
    return service.Actor(principal.user, request.state.request_id)


def _out(alert: Alert, unusual: list[str] | None) -> AlertOut:
    return AlertOut(
        id=alert.id,
        machine_id=alert.machine_id,
        replay_run_id=alert.replay_run_id,
        model_version=alert.model_version,
        detector=alert.detector,
        threshold=alert.threshold,
        started_at=alert.started_at,
        raised_at=alert.raised_at,
        ended_at=alert.ended_at,
        cleared_at=alert.cleared_at,
        active=alert.cleared_at is None,
        peak_score=alert.peak_score,
        status=alert.status,
        unusual=unusual,
    )


def _detail(db: Database, alert: Alert) -> AlertDetail:
    found = service.evidence(db, alert)
    names = service.user_names(db, alert)
    peak = found.peak
    facts = found.facts
    unusual = None
    if facts and facts.february:
        unusual = service.outside_february(
            facts.february,
            load_share=facts.load_share,
            oil_max_c=facts.oil_max_c,
            tank_min_bar=facts.reservoirs_min_bar,
        )
    return AlertDetail(
        **_out(alert, unusual).model_dump(),
        review=ReviewOut(
            acknowledged_at=alert.acknowledged_at,
            acknowledged_by=names.get(alert.acknowledged_by),
            resolved_at=alert.resolved_at,
            resolved_by=names.get(alert.resolved_by),
            outcome=alert.outcome,
            note=alert.resolution_note,
        ),
        thresholds=found.thresholds,
        facts=FactsOut.model_validate(facts, from_attributes=True) if facts else None,
        windows=[
            WindowOut(
                window_start=s.window_start, rule_score=s.rule_score, forest_score=s.forest_score
            )
            for s in found.scores
        ],
        peak_window=(
            PeakOut(
                window_start=peak.window_start,
                features=peak.features,
                outside_envelope=(
                    [OutsideOut(**vars(o)) for o in found.outside]
                    if found.outside is not None
                    else None
                ),
            )
            if peak
            else None
        ),
    )


def _not_found() -> HTTPException:
    return HTTPException(404, "Alert not found.")


@router.get("")
def list_alerts(
    principal: CurrentPrincipal,
    request: Request,
    db: Database,
    machine_id: Annotated[str | None, Query(max_length=50)] = None,
    status: Status | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    before_id: Annotated[int | None, Query(ge=1)] = None,
) -> list[AlertOut]:
    """Newest first, from the replay run shown of each machine. Page with before_id."""
    try:
        alerts = service.list_alerts(
            db,
            _actor(principal, request),
            machine_id=machine_id,
            status=status,
            limit=limit,
            before_id=before_id,
        )
    except service.NotFound:
        raise HTTPException(404, "Machine not found.") from None
    unusual = service.unusual(db, alerts)
    return [_out(a, unusual.get(a.id)) for a in alerts]


@router.get("/{alert_id}")
def get_alert(
    alert_id: AlertId, principal: CurrentPrincipal, request: Request, db: Database
) -> AlertDetail:
    try:
        alert = service.get_alert(db, _actor(principal, request), alert_id)
    except service.NotFound:
        raise _not_found() from None
    return _detail(db, alert)


@router.post("/{alert_id}/acknowledge")
def acknowledge(
    alert_id: AlertId, principal: CurrentPrincipal, request: Request, db: Database
) -> AlertDetail:
    try:
        alert = service.acknowledge(db, _actor(principal, request), alert_id, now=datetime.now(UTC))
    except service.NotFound:
        raise _not_found() from None
    except service.Conflict as error:
        raise HTTPException(409, str(error)) from None
    db.commit()
    return _detail(db, alert)


@router.post("/{alert_id}/resolve")
def resolve(
    alert_id: AlertId,
    resolution: Resolution,
    principal: CurrentPrincipal,
    request: Request,
    db: Database,
) -> AlertDetail:
    try:
        alert = service.resolve(
            db,
            _actor(principal, request),
            alert_id,
            outcome=resolution.outcome,
            note=resolution.note,
            now=datetime.now(UTC),
        )
    except service.NotFound:
        raise _not_found() from None
    except service.Conflict as error:
        raise HTTPException(409, str(error)) from None
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
    db.commit()
    return _detail(db, alert)
