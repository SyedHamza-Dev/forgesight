"""The start page's counts, for the machines the signed-in user may see."""

from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel

from app.modules.identity.api import CurrentPrincipal, Database
from app.modules.overview import service

router = APIRouter(tags=["overview"])


class AlertCounts(BaseModel):
    new: int
    acknowledged: int
    resolved: int


class TicketCounts(BaseModel):
    open: int
    in_progress: int
    done: int
    cancelled: int


class OverviewOut(BaseModel):
    readings_checked: int
    checked_from: datetime | None
    checked_to: datetime | None
    alerts: AlertCounts
    active_alerts: int
    investigations: int
    tickets: TicketCounts


@router.get("/overview")
def overview(principal: CurrentPrincipal, db: Database) -> OverviewOut:
    return OverviewOut.model_validate(service.summary(db, principal.user), from_attributes=True)
