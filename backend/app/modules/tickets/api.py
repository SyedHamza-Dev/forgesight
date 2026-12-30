"""Maintenance tickets on the machines the signed-in user may see."""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Path, Query, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.modules.identity.api import CurrentPrincipal, Database
from app.modules.investigations import service as investigations
from app.modules.tickets import service
from app.modules.tickets.models import Ticket

router = APIRouter(prefix="/tickets", tags=["tickets"])

TicketId = Annotated[int, Path(ge=1, le=2**63 - 1)]
Status = Literal["open", "in_progress", "done", "cancelled"]
Priority = Literal["low", "medium", "high"]


class Create(BaseModel):
    """Written by the person: nothing is copied from the generated explanation."""

    model_config = ConfigDict(extra="forbid")

    investigation_id: int = Field(ge=1, le=2**63 - 1)
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
    note: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    priority: Priority


class Update(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Status | None = None
    priority: Priority | None = None


class TicketSummary(BaseModel):
    id: int
    investigation_id: int
    machine_id: str
    title: str
    priority: Priority
    status: Status
    created_at: datetime
    created_by: str  # display name


class ChangeOut(BaseModel):
    field: Literal["status", "priority"]
    old: str
    new: str
    changed_at: datetime
    changed_by: str  # display name


class TicketOut(TicketSummary):
    note: str
    history: list[ChangeOut]  # newest first


def _actor(principal: CurrentPrincipal, request: Request) -> service.Actor:
    return service.Actor(principal.user, request.state.request_id)


def _summary(ticket: Ticket, creator: str) -> TicketSummary:
    return TicketSummary(
        id=ticket.id,
        investigation_id=ticket.investigation_id,
        machine_id=ticket.machine_id,
        title=ticket.title,
        priority=ticket.priority,
        status=ticket.status,
        created_at=ticket.created_at,
        created_by=creator,
    )


def _out(db: Database, ticket: Ticket) -> TicketOut:
    return TicketOut(
        **_summary(ticket, service.creator_name(db, ticket)).model_dump(),
        note=ticket.note,
        history=[
            ChangeOut(field=c.field, old=c.old, new=c.new, changed_at=c.changed_at, changed_by=name)
            for c, name in service.history(db, ticket)
        ],
    )


@router.post("", status_code=201)
def create(body: Create, principal: CurrentPrincipal, request: Request, db: Database) -> TicketOut:
    try:
        ticket = service.create(
            db,
            _actor(principal, request),
            body.investigation_id,
            title=body.title,
            note=body.note,
            priority=body.priority,
        )
    except investigations.NotFound:
        raise HTTPException(404, "Investigation not found.") from None
    except service.Conflict as error:
        raise HTTPException(409, str(error)) from None
    db.commit()
    return _out(db, ticket)


@router.get("")
def list_tickets(
    principal: CurrentPrincipal,
    request: Request,
    db: Database,
    status: Status | None = None,
    investigation_id: Annotated[int | None, Query(ge=1, le=2**63 - 1)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    before_id: Annotated[int | None, Query(ge=1, le=2**63 - 1)] = None,
) -> list[TicketSummary]:
    """Newest first. Page with before_id."""
    rows = service.list_tickets(
        db,
        _actor(principal, request),
        status=status,
        investigation_id=investigation_id,
        limit=limit,
        before_id=before_id,
    )
    return [_summary(ticket, creator) for ticket, creator in rows]


@router.get("/{ticket_id}")
def get(
    ticket_id: TicketId, principal: CurrentPrincipal, request: Request, db: Database
) -> TicketOut:
    try:
        ticket = service.get(db, _actor(principal, request), ticket_id)
    except service.NotFound:
        raise HTTPException(404, "Ticket not found.") from None
    return _out(db, ticket)


@router.patch("/{ticket_id}")
def update(
    ticket_id: TicketId,
    body: Update,
    principal: CurrentPrincipal,
    request: Request,
    db: Database,
) -> TicketOut:
    try:
        ticket = service.update(
            db,
            _actor(principal, request),
            ticket_id,
            status=body.status,
            priority=body.priority,
        )
    except service.NotFound:
        raise HTTPException(404, "Ticket not found.") from None
    db.commit()
    return _out(db, ticket)
