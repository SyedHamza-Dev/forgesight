"""API keys for programs such as the replayer. Each key has one scope. Callers commit."""

import hashlib
import secrets
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.audit import service as audit
from app.modules.identity.models import ServiceCredential

SCOPES = ("ingest",)


def _digest(key: str) -> str:
    # The key is 256 random bits, so a fast hash is enough (unlike a password).
    return hashlib.sha256(key.encode()).hexdigest()


def create(db: Session, *, name: str, scope: str, actor_type: str = "cli") -> str:
    """Create a credential and return its key. The key is not stored and cannot be shown again."""
    name = name.strip()
    if not 1 <= len(name) <= 50:
        raise ValueError("Name must be 1 to 50 characters.")
    if scope not in SCOPES:
        raise ValueError(f"Scope must be one of: {', '.join(SCOPES)}.")
    if db.scalar(select(ServiceCredential.id).where(ServiceCredential.name == name)) is not None:
        raise ValueError("A credential with this name already exists.")

    key = f"fs_{scope}_{secrets.token_urlsafe(32)}"
    credential = ServiceCredential(name=name, scope=scope, key_hash=_digest(key))
    db.add(credential)
    db.flush()
    audit.record(
        db,
        actor_type=actor_type,
        action="credential.create",
        outcome="allowed",
        resource_type="service_credential",
        resource_id=str(credential.id),
    )
    return key


def revoke(db: Session, *, name: str, actor_type: str = "cli") -> bool:
    credential = db.scalar(
        select(ServiceCredential).where(
            ServiceCredential.name == name.strip(), ServiceCredential.revoked_at.is_(None)
        )
    )
    if credential is None:
        return False
    credential.revoked_at = datetime.now(UTC)
    audit.record(
        db,
        actor_type=actor_type,
        action="credential.revoke",
        outcome="allowed",
        resource_type="service_credential",
        resource_id=str(credential.id),
    )
    return True


def authenticate(db: Session, key: str, *, scope: str) -> ServiceCredential | None:
    """Return the live credential for a key with this scope, and mark it as used."""
    credential = db.scalar(
        select(ServiceCredential).where(
            ServiceCredential.key_hash == _digest(key),
            ServiceCredential.scope == scope,
            ServiceCredential.revoked_at.is_(None),
        )
    )
    if credential is not None:
        credential.last_used_at = datetime.now(UTC)
    return credential
