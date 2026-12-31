"""Counts for the start page (M8): what was checked, and what came of it.

Only counts of things the caller may open anyway: every query is limited to the machines they
may see (docs/security/access-control.md).
"""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select, tuple_
from sqlalchemy.orm import Session

from app.modules.alerts import service as alerts
from app.modules.alerts.models import Alert
from app.modules.detection import model
from app.modules.detection.features import WINDOW
from app.modules.detection.models import WindowScore
from app.modules.identity.models import User
from app.modules.investigations.models import Investigation
from app.modules.tickets.models import Ticket

TICKET_STATUSES = ("open", "in_progress", "done", "cancelled")


@dataclass
class Overview:
    # Checked by the detectors in use, over the replay run shown of each machine.
    readings_checked: int
    checked_from: datetime | None  # dataset time
    checked_to: datetime | None
    # Alerts of those runs, by review status; active ones have not cleared yet.
    alerts: dict[str, int]
    active_alerts: int
    # People's work, kept across replays.
    investigations: int
    tickets: dict[str, int]


def summary(db: Session, user: User) -> Overview:
    visible = alerts.visible_ids(db, user)
    runs = alerts.shown_runs(db, visible)
    detectors = model.current()

    readings = 0
    start = end = None
    if runs and detectors is not None:
        readings, start, end = db.execute(
            select(
                func.coalesce(func.sum(WindowScore.row_count), 0),
                func.min(WindowScore.window_start),
                func.max(WindowScore.window_start),
            ).where(
                tuple_(WindowScore.machine_id, WindowScore.replay_run_id).in_(runs),
                WindowScore.model_version == detectors.version,
            )
        ).one()

    new = acknowledged = resolved = active = 0
    if runs:
        open_review = Alert.resolved_at.is_(None)
        new, acknowledged, resolved, active = db.execute(
            select(
                func.count().filter(open_review, Alert.acknowledged_at.is_(None)),
                func.count().filter(open_review, Alert.acknowledged_at.is_not(None)),
                func.count().filter(Alert.resolved_at.is_not(None)),
                func.count().filter(Alert.cleared_at.is_(None)),
            ).where(tuple_(Alert.machine_id, Alert.replay_run_id).in_(runs))
        ).one()

    investigations = db.scalar(
        select(func.count()).select_from(Investigation).where(Investigation.machine_id.in_(visible))
    )
    tickets = dict(
        db.execute(
            select(Ticket.status, func.count())
            .where(Ticket.machine_id.in_(visible))
            .group_by(Ticket.status)
        ).all()
    )
    return Overview(
        readings_checked=readings,
        checked_from=start,
        checked_to=end + WINDOW if end else None,
        alerts={"new": new, "acknowledged": acknowledged, "resolved": resolved},
        active_alerts=active,
        investigations=investigations,
        tickets={status: tickets.get(status, 0) for status in TICKET_STATUSES},
    )
