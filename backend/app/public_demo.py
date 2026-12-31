"""What changes when the API is open to the internet as a demonstration (ADR-0016).

Off unless PUBLIC_DEMO is set. When it is on, nobody signs in with a password: a visitor becomes a
guest who may look at everything a machine's operator sees and change nothing. The refusals are made
here, before any endpoint, so that a new endpoint is closed until someone opens it.
"""

import secrets
import time
from collections import Counter
from datetime import UTC, datetime

from fastapi import Request
from fastapi.responses import JSONResponse
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.modules.assets.models import Machine, MachineAssignment
from app.modules.identity import service as identity
from app.modules.identity.models import ServiceCredential, User
from app.modules.identity.models import Session as LoginSession

GUEST_EMAIL = "guest@example.com"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
# The only requests that are not reading. Search is one because its question is in the body.
OPEN_PATHS = {"/auth/guest", "/auth/logout", "/knowledge/search"}

# Requests per minute. Opening a page takes about ten.
ALL_LIMIT = 600
VISITOR_LIMIT = 240
GUEST_LIMIT = 20


class PerMinute:
    """Counts in this process, which is enough for the one process a demonstration has."""

    def __init__(self, clock=time.monotonic) -> None:
        self._clock = clock
        self._minute = 0
        self._counts: Counter[str] = Counter()

    def allows(self, key: str, limit: int) -> bool:
        minute = int(self._clock() // 60)
        if minute != self._minute:
            self._minute = minute
            self._counts.clear()
        self._counts[key] += 1
        return self._counts[key] <= limit


requests = PerMinute()


def refuse(request: Request, session_cookie: str, internal: set[str]) -> JSONResponse | None:
    """The refusal of a request, or None when it may go on."""
    path = request.url.path
    if path.lstrip("/").split("/", 1)[0] in internal:
        return JSONResponse({"detail": "Not Found"}, status_code=404)
    # Everyone together first: a visitor who sends a new cookie each time is stopped here, and the
    # counts below stay few.
    visitor = "visitor " + request.cookies.get(session_cookie, "")
    if (
        not requests.allows("all", ALL_LIMIT)
        or not requests.allows(visitor, VISITOR_LIMIT)
        or (path == "/auth/guest" and not requests.allows("guest", GUEST_LIMIT))
    ):
        return JSONResponse(
            {"detail": "Too many requests. Wait a minute, then try again."},
            status_code=429,
            headers={"Retry-After": "60"},
        )
    if request.method not in SAFE_METHODS and path not in OPEN_PATHS:
        return JSONResponse(
            {"detail": "This is a read-only demonstration: nothing can be changed."},
            status_code=403,
        )
    return None


def prepare(db: Session) -> User:
    """Leave one usable account, the guest, who sees every machine. The caller commits."""
    guest = db.scalar(select(User).where(User.email == GUEST_EMAIL))
    if guest is None:
        guest = identity.create_user(
            db,
            email=GUEST_EMAIL,
            display_name="Guest",
            password=secrets.token_urlsafe(32),  # nobody knows it, and nobody needs it
            role="operator",
            actor_type="cli",
        )
    assigned = set(
        db.scalars(
            select(MachineAssignment.machine_id).where(MachineAssignment.user_id == guest.id)
        )
    )
    for machine_id in db.scalars(select(Machine.id)):
        if machine_id not in assigned:
            db.add(MachineAssignment(user_id=guest.id, machine_id=machine_id))
    now = datetime.now(UTC)
    db.execute(update(User).where(User.id != guest.id).values(is_active=False))
    db.execute(update(LoginSession).where(LoginSession.revoked_at.is_(None)).values(revoked_at=now))
    db.execute(
        update(ServiceCredential)
        .where(ServiceCredential.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    return guest
