"""Login sessions, CSRF tokens and the failed-login limit. Callers commit."""

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.modules.audit import service as audit
from app.modules.audit.models import AuditEntry
from app.modules.identity.models import Session as LoginSession
from app.modules.identity.models import User
from app.modules.identity.passwords import verify_password

SESSION_LIFETIME = timedelta(hours=8)
IDLE_TIMEOUT = timedelta(minutes=30)
MAX_FAILED_LOGINS = 5
FAILED_LOGIN_WINDOW = timedelta(minutes=15)


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _too_many_failures(db: Session, email_key: str) -> bool:
    attempts = select(func.max(AuditEntry.id)).where(
        AuditEntry.action == "auth.login",
        AuditEntry.resource_id == email_key,
        AuditEntry.outcome == "allowed",
    )
    failures = db.scalar(
        select(func.count()).where(
            AuditEntry.action == "auth.login",
            AuditEntry.resource_id == email_key,
            AuditEntry.outcome == "failed",
            AuditEntry.id > func.coalesce(attempts.scalar_subquery(), 0),
            AuditEntry.occurred_at > func.now() - FAILED_LOGIN_WINDOW,
        )
    )
    return failures >= MAX_FAILED_LOGINS


class TooManyAttempts(Exception):
    pass


def login(
    db: Session, *, email: str, password: str, request_id: str
) -> tuple[User, str, str] | None:
    """Return (user, session token, CSRF token), or None for bad credentials.

    Every outcome adds an audit entry, so the caller must commit in all cases.
    """
    email = email.strip().lower()
    # The audit log holds a hash, not the typed text, which may be a mistyped password.
    email_key = _digest(email)
    # Serialise attempts for one email so parallel requests cannot pass the limit together.
    db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": email_key})

    def log(outcome: str, user: User | None) -> None:
        audit.record(
            db,
            actor_type="user" if user else "anonymous",
            actor_id=str(user.id) if user else None,
            action="auth.login",
            outcome=outcome,
            resource_type="email_sha256",
            resource_id=email_key,
            request_id=request_id,
        )

    if _too_many_failures(db, email_key):
        log("denied", None)
        raise TooManyAttempts

    user = db.scalar(select(User).where(User.email == email))
    password_ok = verify_password(user.password_hash if user else None, password)
    if not (user and password_ok and user.is_active):
        log("failed", None)
        return None

    token, csrf_token = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    db.add(
        LoginSession(
            user_id=user.id,
            token_hash=_digest(token),
            csrf_token_hash=_digest(csrf_token),
            expires_at=datetime.now(UTC) + SESSION_LIFETIME,
        )
    )
    log("allowed", user)
    return user, token, csrf_token


def authenticate(db: Session, token: str) -> tuple[LoginSession, User] | None:
    """Return the live session for a token and mark it as used."""
    now = datetime.now(UTC)
    row = db.execute(
        select(LoginSession, User)
        .join(User, User.id == LoginSession.user_id)
        .where(
            LoginSession.token_hash == _digest(token),
            LoginSession.revoked_at.is_(None),
            LoginSession.expires_at > now,
            LoginSession.last_seen_at > now - IDLE_TIMEOUT,
            User.is_active,
        )
    ).one_or_none()
    if row is None:
        return None
    session, user = row
    session.last_seen_at = now
    return session, user


def csrf_matches(session: LoginSession, csrf_token: str) -> bool:
    return hmac.compare_digest(session.csrf_token_hash, _digest(csrf_token))


def logout(db: Session, session: LoginSession, *, request_id: str) -> None:
    session.revoked_at = datetime.now(UTC)
    audit.record(
        db,
        actor_type="user",
        actor_id=str(session.user_id),
        action="auth.logout",
        outcome="allowed",
        request_id=request_id,
    )
