from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from app.modules.identity import admin
from app.modules.identity.api import CurrentPrincipal, Database, UserOut
from app.modules.identity.models import User
from app.modules.identity.passwords import MAX_LENGTH, MIN_LENGTH

router = APIRouter(prefix="/admin", tags=["admin"])
Role = Literal["operator", "engineer", "admin"]


class NewUser(BaseModel):
    email: str = Field(max_length=254)
    display_name: str = Field(max_length=100)
    password: str = Field(min_length=MIN_LENGTH, max_length=MAX_LENGTH)
    role: Role


class UserChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Role | None = None
    is_active: bool | None = None


class MachineList(BaseModel):
    machine_ids: list[str] = Field(max_length=100)


class ManagedUser(UserOut):
    is_active: bool
    machine_ids: list[str]


class MachineOut(BaseModel):
    id: str
    name: str


def _actor(principal: CurrentPrincipal, request: Request) -> admin.Actor:
    return admin.Actor(principal.user, request.state.request_id)


def _managed(user: User, machine_ids: list[str]) -> ManagedUser:
    return ManagedUser(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=user.role,
        is_active=user.is_active,
        machine_ids=machine_ids,
    )


@router.get("/users")
def list_users(principal: CurrentPrincipal, request: Request, db: Database) -> list[ManagedUser]:
    return [_managed(*row) for row in admin.list_users(db, _actor(principal, request))]


@router.post("/users", status_code=201)
def create_user(
    new: NewUser, principal: CurrentPrincipal, request: Request, db: Database
) -> ManagedUser:
    try:
        user = admin.create_user(db, _actor(principal, request), **new.model_dump())
    except ValueError as error:
        raise HTTPException(400, str(error)) from None
    db.commit()
    return _managed(user, [])


@router.patch("/users/{user_id}", status_code=204)
def update_user(
    user_id: int,
    change: UserChange,
    principal: CurrentPrincipal,
    request: Request,
    db: Database,
) -> None:
    try:
        admin.update_user(db, _actor(principal, request), user_id, **change.model_dump())
    except admin.UserNotFound:
        raise HTTPException(404, "User not found.") from None
    except ValueError as error:
        raise HTTPException(400, str(error)) from None
    db.commit()


@router.put("/users/{user_id}/machines", status_code=204)
def set_machines(
    user_id: int,
    machines: MachineList,
    principal: CurrentPrincipal,
    request: Request,
    db: Database,
) -> None:
    try:
        admin.set_machines(db, _actor(principal, request), user_id, machines.machine_ids)
    except admin.UserNotFound:
        raise HTTPException(404, "User not found.") from None
    except ValueError as error:
        raise HTTPException(400, str(error)) from None
    db.commit()


@router.get("/machines")
def list_machines(principal: CurrentPrincipal, request: Request, db: Database) -> list[MachineOut]:
    machines = admin.list_machines(db, _actor(principal, request))
    return [MachineOut(id=m.id, name=m.name) for m in machines]
