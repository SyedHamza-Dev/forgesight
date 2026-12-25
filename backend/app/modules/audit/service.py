from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.audit.models import AuditEntry


def record(
    db: Session,
    *,
    actor_type: str,
    action: str,
    outcome: str,
    actor_id: str | None = None,
    resource_type: str | None = None,
    resource_id: str | None = None,
    request_id: str | None = None,
) -> None:
    """Add an audit entry to the current transaction. The caller commits."""
    db.add(
        AuditEntry(
            actor_type=actor_type,
            actor_id=actor_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            outcome=outcome,
            request_id=request_id,
        )
    )


def list_entries(db: Session, *, limit: int, before_id: int | None = None) -> list[AuditEntry]:
    """Newest first. Permission is checked by the caller."""
    query = select(AuditEntry).order_by(AuditEntry.id.desc()).limit(limit)
    if before_id is not None:
        query = query.where(AuditEntry.id < before_id)
    return list(db.scalars(query))


def failures_since_success(db: Session, *, action: str, resource_id: str, window: timedelta) -> int:
    """Failed attempts within the window and after the latest allowed one."""
    same = (AuditEntry.action == action, AuditEntry.resource_id == resource_id)
    last_success = select(func.max(AuditEntry.id)).where(*same, AuditEntry.outcome == "allowed")
    return db.scalar(
        select(func.count()).where(
            *same,
            AuditEntry.outcome == "failed",
            AuditEntry.id > func.coalesce(last_success.scalar_subquery(), 0),
            AuditEntry.occurred_at > func.now() - window,
        )
    )
