"""Event ingestion for programs with an ingest key. People's sessions are not accepted here."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from app.modules.audit import service as audit
from app.modules.identity import service_credentials
from app.modules.identity.api import Database
from app.modules.identity.models import ServiceCredential
from app.modules.telemetry.ingest import MAX_EVENTS_PER_REQUEST, ingest
from app.modules.telemetry.publisher import InboxPublisher

router = APIRouter(prefix="/ingest", tags=["ingest"])
MAX_REPORTED_REJECTIONS = 50


def ingest_credential(
    request: Request,
    db: Database,
    authorization: Annotated[str | None, Header()] = None,
) -> ServiceCredential:
    """Require `Authorization: Bearer <key>` for a live credential with the ingest scope."""
    scheme, _, key = (authorization or "").partition(" ")
    credential = None
    if scheme.lower() == "bearer" and key:
        credential = service_credentials.authenticate(db, key.strip(), scope="ingest")
    if credential is None:
        audit.record(
            db,
            actor_type="anonymous",
            action="auth.access",
            outcome="denied",
            resource_type="endpoint",
            resource_id=f"{request.method} {request.scope['route'].path}",
            request_id=request.state.request_id,
        )
        db.commit()
        raise HTTPException(
            401, "A valid ingest key is required.", headers={"WWW-Authenticate": "Bearer"}
        )
    return credential


IngestCredential = Annotated[ServiceCredential, Depends(ingest_credential)]


class Batch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Each event is validated on its own, so one bad event does not reject the whole batch.
    events: list[Any] = Field(min_length=1, max_length=MAX_EVENTS_PER_REQUEST)


class RejectionOut(BaseModel):
    index: int
    reason: str


class BatchResult(BaseModel):
    accepted: int
    rejected: int
    rejections: list[RejectionOut] = Field(
        description=f"The first {MAX_REPORTED_REJECTIONS} rejections, by position in the batch."
    )


@router.post("/events", status_code=202)
def ingest_events(batch: Batch, credential: IngestCredential, db: Database) -> BatchResult:
    """Accept a batch of telemetry events (event contract, schema version 1).

    Valid events are queued for the worker; invalid ones are stored with the reason.
    Sending the same event again is safe: the worker stores it once.
    """
    accepted, rejections = ingest(
        db, batch.events, credential_id=credential.id, publisher=InboxPublisher(db)
    )
    db.commit()
    return BatchResult(
        accepted=accepted,
        rejected=len(rejections),
        rejections=[
            RejectionOut(index=r.index, reason=r.reason)
            for r in rejections[:MAX_REPORTED_REJECTIONS]
        ],
    )
