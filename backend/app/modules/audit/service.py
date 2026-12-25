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
