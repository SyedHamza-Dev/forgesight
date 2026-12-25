"""Login, logout and the dependencies that protect other endpoints."""

from dataclasses import dataclass
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db import get_db
from app.modules.audit import service as audit
from app.modules.identity import auth
from app.modules.identity.models import Session as LoginSession
from app.modules.identity.models import User
from app.modules.identity.passwords import MAX_LENGTH

SESSION_COOKIE = "forgesight_session"
# Readable by the web app, which sends it back in the X-CSRF-Token header.
CSRF_COOKIE = "forgesight_csrf"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

router = APIRouter(prefix="/auth", tags=["auth"])
Database = Annotated[Session, Depends(get_db)]


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=MAX_LENGTH)


class UserOut(BaseModel):
    id: int
    email: str
    display_name: str
    role: str


@dataclass
class Principal:
    session: LoginSession
    user: User


def _user_out(user: User) -> UserOut:
    return UserOut(id=user.id, email=user.email, display_name=user.display_name, role=user.role)


def current_principal(
    request: Request,
    db: Database,
    token: Annotated[str | None, Cookie(alias=SESSION_COOKIE)] = None,
    csrf_token: Annotated[str | None, Header(alias="X-CSRF-Token")] = None,
) -> Principal:
    """Require a live session, and a CSRF token on requests that change state."""

    def deny(status: int, detail: str, user_id: int | None = None) -> HTTPException:
        audit.record(
            db,
            actor_type="user" if user_id else "anonymous",
            actor_id=str(user_id) if user_id else None,
            action="auth.access",
            outcome="denied",
            resource_type="endpoint",
            resource_id=f"{request.method} {request.scope['route'].path}"[:100],
            request_id=request.state.request_id,
        )
        db.commit()
        return HTTPException(status, detail)

    found = auth.authenticate(db, token) if token else None
    if found is None:
        raise deny(401, "Not logged in.")
    session, user = found
    if request.method not in SAFE_METHODS and not (
        csrf_token and auth.csrf_matches(session, csrf_token)
    ):
        raise deny(403, "Missing or invalid CSRF token.", user.id)
    db.commit()
    return Principal(session, user)


CurrentPrincipal = Annotated[Principal, Depends(current_principal)]


@router.post("/login")
def login(credentials: Credentials, request: Request, response: Response, db: Database) -> UserOut:
    try:
        result = auth.login(
            db,
            email=credentials.email,
            password=credentials.password,
            request_id=request.state.request_id,
        )
    except auth.TooManyAttempts:
        db.commit()
        raise HTTPException(429, "Too many failed attempts. Try again later.") from None
    db.commit()
    if result is None:
        raise HTTPException(401, "Wrong email or password.")

    user, token, csrf_token = result
    max_age = int(auth.SESSION_LIFETIME.total_seconds())
    for name, value, http_only in ((SESSION_COOKIE, token, True), (CSRF_COOKIE, csrf_token, False)):
        response.set_cookie(
            name, value, max_age=max_age, httponly=http_only, secure=True, samesite="strict"
        )
    return _user_out(user)


@router.get("/me")
def me(principal: CurrentPrincipal) -> UserOut:
    return _user_out(principal.user)


@router.post("/logout", status_code=204)
def logout(principal: CurrentPrincipal, request: Request, response: Response, db: Database) -> None:
    auth.logout(db, principal.session, request_id=request.state.request_id)
    db.commit()
    response.delete_cookie(SESSION_COOKIE)
    response.delete_cookie(CSRF_COOKIE)
