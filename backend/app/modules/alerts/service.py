"""Alerts for people: listing, evidence, acknowledge and resolve (M3 step 3.5).

Every function checks permissions and machine scoping itself (docs/security/access-control.md).
The caller commits.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import case, func, select, tuple_
from sqlalchemy.orm import Session

from app.modules.alerts.models import Alert
from app.modules.assets import service as assets
from app.modules.audit import service as audit
from app.modules.detection import model
from app.modules.detection.features import OFF_CURRENT_A
from app.modules.detection.models import WindowScore
from app.modules.identity.models import User
from app.modules.identity.permissions import (
    ACKNOWLEDGE_ALERTS,
    RESOLVE_ALERTS,
    VIEW_ALL_MACHINES,
    allows,
    require,
)
from app.modules.telemetry import queries
from app.modules.telemetry.models import Reading

STATUSES = ("new", "acknowledged", "resolved")
OUTCOMES = ("fault_found", "no_fault_found", "inconclusive")
EVIDENCE_MARGIN = timedelta(hours=1)  # windows shown before the start and after the end
MAX_EVIDENCE_WINDOWS = 2000


class NotFound(Exception):
    """Unknown, or on a machine the caller may not see: the two cannot be told apart."""


class Conflict(Exception):
    pass


@dataclass(frozen=True)
class Actor:
    user: User
    request_id: str


@dataclass
class Outside:
    feature: str
    value: float
    low: float
    high: float


@dataclass
class February:
    """Reference values from the training month, as stored in the model."""

    load_share_median: float  # median share of an hour under load
    load_share_high: float  # upper limit of an hour's share under load
    oil_max_high_c: float  # upper limit of a window's highest oil temperature
    reservoirs_min_low_bar: float  # lower limit of a window's lowest reservoir pressure


@dataclass
class Facts:
    """Plain measurements over the alert, from its first to its last high window."""

    readings: int
    load_share: float  # share of readings with the outlet valve open (under load)
    motor_on_share: float  # share of readings with motor current at or above OFF_CURRENT_A
    oil_max_c: float
    reservoirs_min_bar: float
    february: February | None  # None when the model's values are unavailable


@dataclass
class Evidence:
    scores: list[WindowScore]
    thresholds: dict[str, float]  # per detector, from the model that raised the alert
    peak: WindowScore | None  # the window with the alert's highest score
    outside: list[Outside] | None  # None when the model's limits are unavailable
    facts: Facts | None  # None when no readings of the alert's period are stored


def visible_ids(db: Session, user: User) -> set[str]:
    sees_all = allows(user, VIEW_ALL_MACHINES)
    return {m.id for m in assets.visible_machines(db, user_id=user.id, sees_all=sees_all)}


def deny_view(db: Session, actor: Actor, resource_type: str, resource_id: str) -> None:
    audit.record(
        db,
        actor_type="user",
        actor_id=str(actor.user.id),
        action=f"{resource_type}.view",
        outcome="denied",
        resource_type=resource_type,
        resource_id=resource_id,
        request_id=actor.request_id,
    )
    db.commit()  # so that the caller's rollback cannot lose it


def list_alerts(
    db: Session,
    actor: Actor,
    *,
    machine_id: str | None = None,
    status: str | None = None,
    limit: int = 50,
    before_id: int | None = None,
) -> list[Alert]:
    """Newest first, from each visible machine's latest replay run."""
    visible = visible_ids(db, actor.user)
    if machine_id is not None:
        if machine_id not in visible:
            deny_view(db, actor, "machine", machine_id)
            raise NotFound
        visible = {machine_id}
    runs = []
    for machine in sorted(visible):
        newest = queries.last_received(db, machine)
        if newest is not None:
            runs.append((machine, newest.replay_run_id))
    if not runs:
        return []
    query = (
        select(Alert)
        .where(tuple_(Alert.machine_id, Alert.replay_run_id).in_(runs))
        .order_by(Alert.id.desc())
        .limit(limit)
    )
    if before_id is not None:
        query = query.where(Alert.id < before_id)
    if status == "new":
        query = query.where(Alert.acknowledged_at.is_(None), Alert.resolved_at.is_(None))
    elif status == "acknowledged":
        query = query.where(Alert.acknowledged_at.is_not(None), Alert.resolved_at.is_(None))
    elif status == "resolved":
        query = query.where(Alert.resolved_at.is_not(None))
    return list(db.scalars(query))


def get_alert(db: Session, actor: Actor, alert_id: int, *, for_update: bool = False) -> Alert:
    query = select(Alert).where(Alert.id == alert_id)
    if for_update:
        query = query.with_for_update()
    alert = db.scalars(query).first()
    if alert is None or alert.machine_id not in visible_ids(db, actor.user):
        deny_view(db, actor, "alert", str(alert_id))
        raise NotFound
    return alert


def evidence(db: Session, alert: Alert) -> Evidence:
    """Window scores around the alert and the features outside the normal envelope at its
    peak. Collected by code from stored scores; nothing here is a diagnosis."""
    scores = list(
        db.scalars(
            select(WindowScore)
            .where(
                WindowScore.machine_id == alert.machine_id,
                WindowScore.replay_run_id == alert.replay_run_id,
                WindowScore.model_version == alert.model_version,
                WindowScore.window_start >= alert.started_at - EVIDENCE_MARGIN,
                WindowScore.window_start < alert.ended_at + EVIDENCE_MARGIN,
            )
            .order_by(WindowScore.window_start)
            .limit(MAX_EVIDENCE_WINDOWS)
        )
    )
    column = "rule_score" if alert.detector == model.RULE_BASELINE else "forest_score"
    during = [s for s in scores if alert.started_at <= s.window_start < alert.ended_at]
    peak = max(during, key=lambda s: getattr(s, column), default=None)

    detectors = model.current()
    same_model = detectors is not None and detectors.version == alert.model_version
    thresholds = dict(detectors.thresholds) if same_model else {}
    thresholds[alert.detector] = alert.threshold
    outside = None
    if same_model and peak is not None:
        outside = [
            Outside(name, value, limits.low, limits.high)
            for name, limits in detectors.limits.items()
            if (value := peak.features.get(name)) is not None
            and not limits.low <= value <= limits.high
        ]
    february = None
    if same_model:
        february = February(
            load_share_median=detectors.medians["load_fraction_1h"],
            load_share_high=detectors.limits["load_fraction_1h"].high,
            oil_max_high_c=detectors.limits["oil_temperature_max"].high,
            reservoirs_min_low_bar=detectors.limits["reservoirs_min"].low,
        )
    return Evidence(
        scores=scores,
        thresholds=thresholds,
        peak=peak,
        outside=outside,
        facts=_facts(db, alert, february),
    )


def _facts(db: Session, alert: Alert, february: February | None) -> Facts | None:
    row = db.execute(
        select(
            func.count(),
            func.avg(case((Reading.dv_electric, 1.0), else_=0.0)),
            func.avg(case((Reading.motor_current_a >= OFF_CURRENT_A, 1.0), else_=0.0)),
            func.max(Reading.oil_temperature_c),
            func.min(Reading.reservoirs_bar),
        ).where(
            Reading.machine_id == alert.machine_id,
            Reading.replay_run_id == alert.replay_run_id,
            Reading.event_time >= alert.started_at,
            Reading.event_time < alert.ended_at,
        )
    ).one()
    count, load, motor_on, oil_max, reservoirs_min = row
    if not count:
        return None
    return Facts(
        readings=count,
        load_share=float(load),
        motor_on_share=float(motor_on),
        oil_max_c=oil_max,
        reservoirs_min_bar=reservoirs_min,
        february=february,
    )


def user_names(db: Session, alert: Alert) -> dict[int, str]:
    ids = {i for i in (alert.acknowledged_by, alert.resolved_by) if i is not None}
    if not ids:
        return {}
    return dict(db.execute(select(User.id, User.display_name).where(User.id.in_(ids))).all())


def _record(db: Session, actor: Actor, action: str, outcome: str, alert_id: int) -> None:
    audit.record(
        db,
        actor_type="user",
        actor_id=str(actor.user.id),
        action=action,
        outcome=outcome,
        resource_type="alert",
        resource_id=str(alert_id),
        request_id=actor.request_id,
    )


def acknowledge(db: Session, actor: Actor, alert_id: int, *, now: datetime) -> Alert:
    require(db, actor.user, ACKNOWLEDGE_ALERTS, request_id=actor.request_id)
    alert = get_alert(db, actor, alert_id, for_update=True)
    if alert.acknowledged_at is not None or alert.resolved_at is not None:
        _record(db, actor, "alert.acknowledge", "failed", alert_id)
        db.commit()
        raise Conflict("The alert was already acknowledged or resolved.")
    alert.acknowledged_at, alert.acknowledged_by = now, actor.user.id
    _record(db, actor, "alert.acknowledge", "allowed", alert_id)
    return alert


def resolve(
    db: Session, actor: Actor, alert_id: int, *, outcome: str, note: str, now: datetime
) -> Alert:
    """Close the review with an outcome and a note. Acknowledging first is not required."""
    require(db, actor.user, RESOLVE_ALERTS, request_id=actor.request_id)
    if outcome not in OUTCOMES:
        raise ValueError("Unknown outcome.")
    note = note.strip()
    if not note:
        raise ValueError("A note is required.")
    alert = get_alert(db, actor, alert_id, for_update=True)
    if alert.resolved_at is not None:
        _record(db, actor, "alert.resolve", "failed", alert_id)
        db.commit()
        raise Conflict("The alert was already resolved.")
    alert.resolved_at, alert.resolved_by = now, actor.user.id
    alert.outcome, alert.resolution_note = outcome, note
    _record(db, actor, "alert.resolve", "allowed", alert_id)
    return alert
