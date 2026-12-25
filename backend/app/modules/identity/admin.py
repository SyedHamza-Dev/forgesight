"""User administration. Every function checks the caller's permission. Callers commit."""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.assets import service as assets
from app.modules.audit import service as audit
from app.modules.identity import auth, service
from app.modules.identity.models import User
from app.modules.identity.permissions import MANAGE_USERS, require


class UserNotFound(Exception):
    pass


@dataclass
class Actor:
    user: User
    request_id: str


def _require(db: Session, actor: Actor) -> None:
    require(db, actor.user, MANAGE_USERS, request_id=actor.request_id)


def _log(db: Session, actor: Actor, action: str, user_id: int) -> None:
    audit.record(
        db,
        actor_type="user",
        actor_id=str(actor.user.id),
        action=action,
        outcome="allowed",
        resource_type="user",
        resource_id=str(user_id),
        request_id=actor.request_id,
    )


def _get(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise UserNotFound
    return user


def list_users(db: Session, actor: Actor) -> list[tuple[User, list[str]]]:
    _require(db, actor)
    assignments = assets.assignments_by_user(db)
    users = db.scalars(select(User).order_by(User.id))
    return [(user, assignments.get(user.id, [])) for user in users]


def list_machines(db: Session, actor: Actor):
    _require(db, actor)
    return assets.list_machines(db)


def create_user(
    db: Session, actor: Actor, *, email: str, display_name: str, password: str, role: str
) -> User:
    _require(db, actor)
    return service.create_user(
        db,
        email=email,
        display_name=display_name,
        password=password,
        role=role,
        actor_type="user",
        actor_id=str(actor.user.id),
        request_id=actor.request_id,
    )


def update_user(
    db: Session, actor: Actor, user_id: int, *, role: str | None, is_active: bool | None
) -> User:
    _require(db, actor)
    # Lock the active admins so two requests cannot remove the last two at once.
    admins = db.scalars(
        select(User.id)
        .where(User.role == "admin", User.is_active)
        .order_by(User.id)
        .with_for_update()
    ).all()
    user = _get(db, user_id)
    loses_admin = (role is not None and role != "admin") or is_active is False
    if loses_admin and admins == [user.id]:
        raise ValueError("The last active admin cannot be disabled or demoted.")

    if role is not None and role != user.role:
        user.role = role
        _log(db, actor, f"user.set_role.{role}", user.id)
    if is_active is not None and is_active != user.is_active:
        user.is_active = is_active
        if not is_active:
            # So that enabling the account again does not revive old sessions.
            auth.revoke_all_sessions(db, user.id)
        _log(db, actor, "user.enable" if is_active else "user.disable", user.id)
    return user


def set_machines(db: Session, actor: Actor, user_id: int, machine_ids: list[str]) -> None:
    _require(db, actor)
    user = _get(db, user_id)
    assets.set_assignments(db, user.id, machine_ids)
    _log(db, actor, "user.set_machines", user.id)
