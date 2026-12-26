from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.modules.assets.models import Machine, MachineAssignment


def list_machines(db: Session) -> list[Machine]:
    return list(db.scalars(select(Machine).order_by(Machine.id)))


def visible_machines(db: Session, *, user_id: int, sees_all: bool) -> list[Machine]:
    """Machines a user may see: all of them, or only those assigned to the user."""
    query = select(Machine).order_by(Machine.id)
    if not sees_all:
        query = query.join(MachineAssignment).where(MachineAssignment.user_id == user_id)
    return list(db.scalars(query))


def assignments_by_user(db: Session) -> dict[int, list[str]]:
    result: dict[int, list[str]] = {}
    query = select(MachineAssignment).order_by(MachineAssignment.machine_id)
    for row in db.scalars(query):
        result.setdefault(row.user_id, []).append(row.machine_id)
    return result


def set_assignments(db: Session, user_id: int, machine_ids: list[str]) -> None:
    """Replace a user's machine assignments. The caller commits."""
    wanted = set(machine_ids)
    known = set(db.scalars(select(Machine.id).where(Machine.id.in_(wanted))))
    if wanted - known:
        raise ValueError("Unknown machine.")
    db.execute(delete(MachineAssignment).where(MachineAssignment.user_id == user_id))
    db.add_all(MachineAssignment(user_id=user_id, machine_id=m) for m in sorted(wanted))
