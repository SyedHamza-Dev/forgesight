from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, ConfigDict

from app.modules.audit import service
from app.modules.identity.api import CurrentPrincipal, Database
from app.modules.identity.permissions import VIEW_AUDIT, require

router = APIRouter(prefix="/admin", tags=["admin"])


class EntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    occurred_at: datetime
    actor_type: str
    actor_id: str | None
    action: str
    resource_type: str | None
    resource_id: str | None
    outcome: str
    request_id: str | None


@router.get("/audit")
def list_audit(
    principal: CurrentPrincipal,
    request: Request,
    db: Database,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    before_id: Annotated[int | None, Query(ge=1)] = None,
) -> list[EntryOut]:
    """Newest first. Pass the last id as before_id to get the next page."""
    require(db, principal.user, VIEW_AUDIT, request_id=request.state.request_id)
    return service.list_entries(db, limit=limit, before_id=before_id)
