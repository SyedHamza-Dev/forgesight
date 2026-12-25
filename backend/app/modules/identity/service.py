from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.audit import service as audit
from app.modules.identity.models import ROLES, User
from app.modules.identity.passwords import hash_password


def create_user(
    db: Session,
    *,
    email: str,
    display_name: str,
    password: str,
    role: str,
    actor_type: str,
    actor_id: str | None = None,
    request_id: str | None = None,
) -> User:
    """Create a user and audit it in the same transaction. The caller commits."""
    email = email.strip().lower()
    display_name = display_name.strip()
    local, _, domain = email.partition("@")
    if not local or "." not in domain or len(email) > 254:
        raise ValueError("Enter a valid email address.")
    if not 1 <= len(display_name) <= 100:
        raise ValueError("Name must be 1 to 100 characters.")
    if role not in ROLES:
        raise ValueError(f"Role must be one of: {', '.join(ROLES)}.")
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise ValueError("A user with this email already exists.")

    user = User(
        email=email,
        display_name=display_name,
        password_hash=hash_password(password),
        role=role,
    )
    db.add(user)
    db.flush()
    audit.record(
        db,
        actor_type=actor_type,
        actor_id=actor_id,
        request_id=request_id,
        action="user.create",
        outcome="allowed",
        resource_type="user",
        resource_id=str(user.id),
    )
    return user
