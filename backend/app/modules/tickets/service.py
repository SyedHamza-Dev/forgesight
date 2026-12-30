"""Tickets: maintenance work a person asks for after an investigation (M5 step 5.6).

Engineers and admins create and change them; everyone who may see the machine may read them.
Every function checks this itself (docs/security/access-control.md). The caller commits.
"""

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.modules.alerts import service as alerts
from app.modules.audit import service as audit
from app.modules.identity.models import User
from app.modules.identity.permissions import MANAGE_TICKETS, require
from app.modules.investigations import service as investigations
from app.modules.tickets.models import Ticket, TicketChange

Actor = alerts.Actor


class NotFound(Exception):
    """Unknown, or on a machine the caller may not see: the two cannot be told apart."""


class Conflict(Exception):
    pass


def _record(
    db: Session, actor: Actor, action: str, outcome: str, resource_type: str, resource_id: int
) -> None:
    audit.record(
        db,
        actor_type="user",
        actor_id=str(actor.user.id),
        action=action,
        outcome=outcome,
        resource_type=resource_type,
        resource_id=str(resource_id),
        request_id=actor.request_id,
    )


def create(
    db: Session, actor: Actor, investigation_id: int, *, title: str, note: str, priority: str
) -> Ticket:
    """Raises investigations.NotFound for an investigation the caller may not see."""
    require(db, actor.user, MANAGE_TICKETS, request_id=actor.request_id)
    investigation = investigations.get(db, actor, investigation_id)
    # The unique key decides, so two people pressing the button at once make one ticket.
    ticket = db.scalars(
        insert(Ticket)
        .values(
            investigation_id=investigation.id,
            machine_id=investigation.machine_id,
            title=title,
            note=note,
            priority=priority,
            status="open",
            created_by=actor.user.id,
        )
        .on_conflict_do_nothing(index_elements=[Ticket.investigation_id])
        .returning(Ticket)
    ).first()
    if ticket is None:
        _record(db, actor, "ticket.create", "failed", "investigation", investigation_id)
        db.commit()
        raise Conflict("This investigation already has a ticket.")
    _record(db, actor, "ticket.create", "allowed", "ticket", ticket.id)
    return ticket


def get(db: Session, actor: Actor, ticket_id: int, *, for_update: bool = False) -> Ticket:
    query = select(Ticket).where(Ticket.id == ticket_id)
    if for_update:
        query = query.with_for_update()
    ticket = db.scalars(query).first()
    if ticket is None or ticket.machine_id not in alerts.visible_ids(db, actor.user):
        alerts.deny_view(db, actor, "ticket", str(ticket_id))
        raise NotFound
    return ticket


def update(
    db: Session,
    actor: Actor,
    ticket_id: int,
    *,
    status: str | None = None,
    priority: str | None = None,
) -> Ticket:
    """Any status may follow any other, so a mistake can be put right; the history keeps each
    change. A value that is already set changes nothing."""
    require(db, actor.user, MANAGE_TICKETS, request_id=actor.request_id)
    ticket = get(db, actor, ticket_id, for_update=True)
    changed = False
    for field, new in (("status", status), ("priority", priority)):
        old = getattr(ticket, field)
        if new is None or new == old:
            continue
        setattr(ticket, field, new)
        db.add(
            TicketChange(
                ticket_id=ticket.id, field=field, old=old, new=new, changed_by=actor.user.id
            )
        )
        changed = True
    if changed:
        _record(db, actor, "ticket.update", "allowed", "ticket", ticket.id)
    return ticket


def list_tickets(
    db: Session,
    actor: Actor,
    *,
    status: str | None = None,
    investigation_id: int | None = None,
    limit: int = 50,
    before_id: int | None = None,
) -> list[tuple[Ticket, str]]:
    """(ticket, creator's name) on the caller's machines, newest first."""
    query = (
        select(Ticket, User.display_name)
        .join(User, User.id == Ticket.created_by)
        .where(Ticket.machine_id.in_(alerts.visible_ids(db, actor.user)))
        .order_by(Ticket.id.desc())
        .limit(limit)
    )
    if status is not None:
        query = query.where(Ticket.status == status)
    if investigation_id is not None:
        query = query.where(Ticket.investigation_id == investigation_id)
    if before_id is not None:
        query = query.where(Ticket.id < before_id)
    return [tuple(row) for row in db.execute(query).all()]


def creator_name(db: Session, ticket: Ticket) -> str:
    return db.scalar(select(User.display_name).where(User.id == ticket.created_by))


def history(db: Session, ticket: Ticket) -> list[tuple[TicketChange, str]]:
    """(change, name of who made it), newest first."""
    rows = db.execute(
        select(TicketChange, User.display_name)
        .join(User, User.id == TicketChange.changed_by)
        .where(TicketChange.ticket_id == ticket.id)
        .order_by(TicketChange.id.desc())
    ).all()
    return [tuple(row) for row in rows]
