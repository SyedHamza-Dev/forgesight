"""Who may do what. Services call require() so every entry point shares the check."""

from sqlalchemy.orm import Session

from app.modules.audit import service as audit
from app.modules.identity.models import User

MANAGE_USERS = "users.manage"
VIEW_AUDIT = "audit.view"

# Deny by default: an action is allowed only for the roles listed here.
# Matrix: docs/security/access-control.md
ALLOWED_ROLES: dict[str, frozenset[str]] = {
    MANAGE_USERS: frozenset({"admin"}),
    VIEW_AUDIT: frozenset({"admin"}),
}


class PermissionDenied(Exception):
    pass


def require(db: Session, actor: User, action: str, *, request_id: str) -> None:
    """Raise PermissionDenied, after committing an audit entry for the refusal."""
    if actor.role in ALLOWED_ROLES.get(action, frozenset()):
        return
    audit.record(
        db,
        actor_type="user",
        actor_id=str(actor.id),
        action="permission.check",
        outcome="denied",
        resource_type="permission",
        resource_id=action,
        request_id=request_id,
    )
    # Committed here so that the caller's rollback cannot lose it.
    db.commit()
    raise PermissionDenied
