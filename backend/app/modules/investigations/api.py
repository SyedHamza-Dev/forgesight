"""Investigations: the evidence code collected for an alert. No explanation yet (step 5.4)."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Request
from pydantic import BaseModel, Field

from app.modules.alerts import service as alerts
from app.modules.identity.api import CurrentPrincipal, Database
from app.modules.investigations import service
from app.modules.investigations.collector import Package
from app.modules.investigations.models import Investigation
from app.modules.knowledge.api import get_embedder
from app.modules.knowledge.embeddings import Embedder

router = APIRouter(prefix="/investigations", tags=["investigations"])

InvestigationId = Annotated[int, Path(ge=1, le=2**63 - 1)]


class Start(BaseModel):
    alert_id: int = Field(ge=1, le=2**63 - 1)


class InvestigationOut(BaseModel):
    id: int
    alert_id: int
    machine_id: str
    created_at: datetime
    created_by: str  # display name
    package: Package


def _actor(principal: CurrentPrincipal, request: Request) -> service.Actor:
    return service.Actor(principal.user, request.state.request_id)


def _out(db: Database, investigation: Investigation) -> InvestigationOut:
    return InvestigationOut(
        id=investigation.id,
        alert_id=investigation.alert_id,
        machine_id=investigation.machine_id,
        created_at=investigation.created_at,
        created_by=service.creator_name(db, investigation),
        package=Package.model_validate(investigation.package),
    )


@router.post("", status_code=201)
def start(
    body: Start,
    principal: CurrentPrincipal,
    request: Request,
    db: Database,
    embedder: Annotated[Embedder, Depends(get_embedder)],
) -> InvestigationOut:
    try:
        investigation = service.start(db, _actor(principal, request), body.alert_id, embedder)
    except alerts.NotFound:
        raise HTTPException(404, "Alert not found.") from None
    db.commit()
    return _out(db, investigation)


@router.get("/{investigation_id}")
def get(
    investigation_id: InvestigationId, principal: CurrentPrincipal, request: Request, db: Database
) -> InvestigationOut:
    try:
        investigation = service.get(db, _actor(principal, request), investigation_id)
    except service.NotFound:
        raise HTTPException(404, "Investigation not found.") from None
    return _out(db, investigation)
