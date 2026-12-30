"""Investigations for people (M5 step 5.3).

Engineers and admins start one from an alert; everyone who may see the machine may open it, as
with alerts (docs/security/access-control.md). The caller commits.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.alerts import service as alerts
from app.modules.audit import service as audit
from app.modules.identity.models import User
from app.modules.identity.permissions import START_INVESTIGATIONS, require
from app.modules.investigations import collector
from app.modules.investigations.models import Explanation, Investigation
from app.modules.knowledge.embeddings import Embedder

Actor = alerts.Actor


class NotFound(Exception):
    """Unknown, or on a machine the caller may not see: the two cannot be told apart."""


def start(db: Session, actor: Actor, alert_id: int, embedder: Embedder) -> Investigation:
    """Collect and store the evidence package. Raises alerts.NotFound for an alert the caller
    may not see."""
    require(db, actor.user, START_INVESTIGATIONS, request_id=actor.request_id)
    alert = alerts.get_alert(db, actor, alert_id)
    package = collector.collect(db, alert, embedder)
    investigation = Investigation(
        alert_id=alert.id,
        machine_id=alert.machine_id,
        created_by=actor.user.id,
        package=package.model_dump(mode="json"),
    )
    db.add(investigation)
    db.flush()
    # The worker writes the explanation (jobs.py); the evidence is complete without it.
    db.add(Explanation(investigation_id=investigation.id, status="pending", attempts=0))
    audit.record(
        db,
        actor_type="user",
        actor_id=str(actor.user.id),
        action="investigation.start",
        outcome="allowed",
        resource_type="investigation",
        resource_id=str(investigation.id),
        request_id=actor.request_id,
    )
    return investigation


def get(db: Session, actor: Actor, investigation_id: int) -> Investigation:
    investigation = db.get(Investigation, investigation_id)
    if investigation is None or investigation.machine_id not in alerts.visible_ids(db, actor.user):
        alerts.deny_view(db, actor, "investigation", str(investigation_id))
        raise NotFound
    return investigation


def list_for_alert(
    db: Session, actor: Actor, alert_id: int
) -> list[tuple[Investigation, str, str]]:
    """(investigation, explanation status, starter's name), newest first. Raises
    alerts.NotFound for an alert the caller may not see."""
    alert = alerts.get_alert(db, actor, alert_id)
    rows = db.execute(
        select(Investigation, Explanation.status, User.display_name)
        .join(Explanation, Explanation.investigation_id == Investigation.id)
        .join(User, User.id == Investigation.created_by)
        .where(Investigation.alert_id == alert.id)
        .order_by(Investigation.id.desc())
    ).all()
    return [tuple(row) for row in rows]


def explanation_of(db: Session, investigation: Investigation) -> Explanation:
    return db.get(Explanation, investigation.id)


def creator_name(db: Session, investigation: Investigation) -> str:
    return db.scalar(select(User.display_name).where(User.id == investigation.created_by))
