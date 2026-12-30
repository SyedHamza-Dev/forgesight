"""Who may do what. Services call require() so every entry point shares the check."""

from sqlalchemy.orm import Session

from app.modules.audit import service as audit
from app.modules.identity.models import User

MANAGE_USERS = "users.manage"
VIEW_AUDIT = "audit.view"
# Everyone sees the machines assigned to them; roles listed here see every machine.
VIEW_ALL_MACHINES = "machines.view_all"
ACKNOWLEDGE_ALERTS = "alerts.acknowledge"
RESOLVE_ALERTS = "alerts.resolve"
# Every signed-in user reads documents for everyone; these roles also read restricted ones.
READ_RESTRICTED_DOCUMENTS = "documents.read_restricted"
# Investigations are seen like alerts: by everyone who may see the machine.
START_INVESTIGATIONS = "investigations.start"
# Tickets too are seen by everyone who may see the machine.
MANAGE_TICKETS = "tickets.manage"

# Deny by default: an action is allowed only for the roles listed here.
# Matrix: docs/security/access-control.md
ALLOWED_ROLES: dict[str, frozenset[str]] = {
    MANAGE_USERS: frozenset({"admin"}),
    VIEW_AUDIT: frozenset({"admin"}),
    VIEW_ALL_MACHINES: frozenset({"admin"}),
    ACKNOWLEDGE_ALERTS: frozenset({"operator", "engineer", "admin"}),
    RESOLVE_ALERTS: frozenset({"engineer", "admin"}),
    READ_RESTRICTED_DOCUMENTS: frozenset({"engineer", "admin"}),
    START_INVESTIGATIONS: frozenset({"engineer", "admin"}),
    MANAGE_TICKETS: frozenset({"engineer", "admin"}),
}


class PermissionDenied(Exception):
    pass


def allows(actor: User, action: str) -> bool:
    """Check without auditing, for choosing what to show rather than refusing a request."""
    return actor.role in ALLOWED_ROLES.get(action, frozenset())


def require(db: Session, actor: User, action: str, *, request_id: str) -> None:
    """Raise PermissionDenied, after committing an audit entry for the refusal."""
    if allows(actor, action):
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
