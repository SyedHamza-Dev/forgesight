import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import app
from app.modules.audit.models import AuditEntry
from app.modules.investigations.models import Investigation
from app.modules.tickets.models import Ticket
from tests.test_alerts import add_alert, assigned
from tests.users import signed_in

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]

MACHINE = "compressor-001"
WORK = {"title": "Check the outlet valve", "note": "Oil ran hot under load.", "priority": "high"}


@pytest.fixture
def db(engines):
    _, app_engine = engines

    def test_db():
        with Session(app_engine) as session:
            yield session

    app.dependency_overrides[get_db] = test_db
    with Session(app_engine) as session:
        yield session
    app.dependency_overrides.clear()


def add_investigation(db, user_id, *, minutes=0) -> int:
    """A stored investigation; tickets never read its package."""
    investigation = Investigation(
        alert_id=add_alert(db, uuid.uuid4(), minutes=minutes),
        machine_id=MACHINE,
        created_by=user_id,
        package={},
    )
    db.add(investigation)
    db.commit()
    return investigation.id


def create(client, investigation_id, **changes):
    return client.post("/tickets", json={"investigation_id": investigation_id, **WORK, **changes})


def entries(db, action):
    query = select(AuditEntry).where(AuditEntry.action == action).order_by(AuditEntry.id)
    return [(e.outcome, e.resource_type, e.resource_id) for e in db.scalars(query)]


def stored(db):
    return db.scalar(select(func.count()).select_from(Ticket))


def test_an_engineer_creates_a_ticket_and_changes_it(db):
    engineer, user_id = assigned(db, "engineer")
    investigation_id = add_investigation(db, user_id)

    response = create(engineer, investigation_id, title="  Check the outlet valve ")

    assert response.status_code == 201, response.text
    ticket = response.json()
    created_at = ticket.pop("created_at")
    assert created_at
    assert ticket == {
        "id": ticket["id"],
        "investigation_id": investigation_id,
        "machine_id": MACHINE,
        **WORK,
        "status": "open",
        "created_by": "engineer",
        "history": [],
    }
    path = f"/tickets/{ticket['id']}"

    assert engineer.patch(path, json={"status": "in_progress"}).status_code == 200
    changed = engineer.patch(path, json={"status": "done", "priority": "low"}).json()

    assert (changed["status"], changed["priority"]) == ("done", "low")
    assert [(c["field"], c["old"], c["new"], c["changed_by"]) for c in changed["history"]] == [
        ("priority", "high", "low", "engineer"),
        ("status", "in_progress", "done", "engineer"),
        ("status", "open", "in_progress", "engineer"),
    ]
    assert engineer.get(path).json() == changed
    ticket_id = str(ticket["id"])
    assert entries(db, "ticket.create") == [("allowed", "ticket", ticket_id)]
    assert entries(db, "ticket.update") == [("allowed", "ticket", ticket_id)] * 2


def test_setting_the_same_value_adds_no_history(db):
    admin, user_id = signed_in(db, "admin")
    ticket_id = create(admin, add_investigation(db, user_id)).json()["id"]

    response = admin.patch(f"/tickets/{ticket_id}", json={"status": "open", "priority": "high"})

    assert (response.status_code, response.json()["history"]) == (200, [])
    assert entries(db, "ticket.update") == []


def test_an_investigation_has_one_ticket(db):
    admin, user_id = signed_in(db, "admin")
    investigation_id = add_investigation(db, user_id)

    with ThreadPoolExecutor(2) as pool:
        codes = list(pool.map(lambda _: create(admin, investigation_id).status_code, range(2)))

    assert sorted(codes) == [201, 409]
    assert stored(db) == 1
    assert ("failed", "investigation", str(investigation_id)) in entries(db, "ticket.create")


def test_operators_read_tickets_of_their_machines_but_cannot_write(db):
    admin, user_id = signed_in(db, "admin")
    ticket_id = create(admin, add_investigation(db, user_id)).json()["id"]
    second = add_investigation(db, user_id, minutes=60)
    operator, _ = assigned(db, "operator")

    assert operator.get(f"/tickets/{ticket_id}").status_code == 200
    assert [t["id"] for t in operator.get("/tickets").json()] == [ticket_id]
    assert create(operator, second).status_code == 403
    assert operator.patch(f"/tickets/{ticket_id}", json={"status": "done"}).status_code == 403
    assert entries(db, "permission.check") == [("denied", "permission", "tickets.manage")] * 2
    assert stored(db) == 1
    assert admin.get(f"/tickets/{ticket_id}").json()["status"] == "open"


def test_an_engineer_cannot_reach_another_machines_tickets(db):
    admin, user_id = signed_in(db, "admin")
    investigation_id = add_investigation(db, user_id)
    ticket_id = create(admin, investigation_id).json()["id"]
    second = add_investigation(db, user_id, minutes=60)
    engineer, _ = signed_in(db, "engineer")  # no machine assigned

    assert engineer.get("/tickets").json() == []
    assert engineer.get(f"/tickets?investigation_id={investigation_id}").json() == []
    for unseen in (ticket_id, 999999):
        for response in (
            engineer.get(f"/tickets/{unseen}"),
            engineer.patch(f"/tickets/{unseen}", json={"status": "done"}),
        ):
            assert (response.status_code, response.json()["detail"]) == (404, "Ticket not found.")
    for unseen in (second, 999999):
        response = create(engineer, unseen)
        assert (response.status_code, response.json()["detail"]) == (
            404,
            "Investigation not found.",
        )
    assert entries(db, "ticket.view") == [
        ("denied", "ticket", str(ticket_id)),
        ("denied", "ticket", str(ticket_id)),
        ("denied", "ticket", "999999"),
        ("denied", "ticket", "999999"),
    ]
    assert stored(db) == 1


def test_the_list_is_newest_first_with_filters_and_pages(db):
    admin, user_id = signed_in(db, "admin")
    investigations = [add_investigation(db, user_id, minutes=60 * i) for i in range(3)]
    first, second, third = (create(admin, i).json()["id"] for i in investigations)
    admin.patch(f"/tickets/{second}", json={"status": "done"})

    def ids(query=""):
        return [t["id"] for t in admin.get(f"/tickets{query}").json()]

    assert ids() == [third, second, first]
    assert ids("?status=done") == [second]
    assert ids("?status=open") == [third, first]
    assert ids(f"?investigation_id={investigations[0]}") == [first]
    assert ids("?limit=1") == [third]
    assert ids(f"?limit=1&before_id={third}") == [second]


@pytest.mark.parametrize(
    "changes",
    [
        {"title": "   "},
        {"title": "x" * 151},
        {"note": ""},
        {"note": "x" * 2001},
        {"priority": "urgent"},
        {"status": "done"},  # a new ticket is always open
    ],
)
def test_invalid_tickets_are_refused(db, changes):
    admin, user_id = signed_in(db, "admin")

    assert create(admin, add_investigation(db, user_id), **changes).status_code == 422
    assert stored(db) == 0


def test_only_status_and_priority_can_change(db):
    admin, user_id = signed_in(db, "admin")
    ticket_id = create(admin, add_investigation(db, user_id)).json()["id"]
    path = f"/tickets/{ticket_id}"

    assert admin.patch(path, json={"title": "Something else"}).status_code == 422
    assert admin.patch(path, json={"status": "closed"}).status_code == 422
    admin.patch(path, json={"status": "done"})
    # The database role is limited too, so a bug in the API cannot rewrite what happened.
    for statement in (
        "UPDATE tickets SET note = 'changed'",
        "DELETE FROM tickets",
        "UPDATE ticket_changes SET new = 'open'",
        "DELETE FROM ticket_changes",
    ):
        with pytest.raises(ProgrammingError, match="permission denied"):
            db.execute(text(statement))
        db.rollback()


def test_writing_needs_a_session_and_the_csrf_header(db):
    admin, user_id = signed_in(db, "admin")
    investigation_id = add_investigation(db, user_id)
    signed_out = TestClient(app, base_url="https://testserver")

    assert create(signed_out, investigation_id).status_code == 401
    assert signed_out.get("/tickets").status_code == 401
    del admin.headers["X-CSRF-Token"]
    assert create(admin, investigation_id).status_code == 403
    assert stored(db) == 0
