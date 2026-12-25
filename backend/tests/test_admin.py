import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import app
from app.modules.audit.models import AuditEntry
from app.modules.identity import service

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]

PASSWORD = "a-long-test-password"
NEW_USER = {
    "email": "new@example.com",
    "display_name": "New",
    "password": PASSWORD,
    "role": "operator",
}
ADMIN_ENDPOINTS = [
    ("GET", "/admin/users", None),
    ("POST", "/admin/users", NEW_USER),
    ("PATCH", "/admin/users/{user_id}", {"role": "admin"}),
    ("PUT", "/admin/users/{user_id}/machines", {"machine_ids": []}),
    ("GET", "/admin/machines", None),
    ("GET", "/admin/audit", None),
]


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


def signed_in(db, role, name=None):
    """Create a user and return (client logged in as them, user id)."""
    email = f"{name or role}@example.com"
    user = service.create_user(
        db, email=email, display_name=role, password=PASSWORD, role=role, actor_type="cli"
    )
    db.commit()
    client = TestClient(app, base_url="https://testserver")
    assert client.post("/auth/login", json={"email": email, "password": PASSWORD}).is_success
    client.headers["X-CSRF-Token"] = client.cookies["forgesight_csrf"]
    return client, user.id


def call(client, method, path, body, user_id=1):
    return client.request(method, path.format(user_id=user_id), json=body)


def test_every_admin_endpoint_is_listed_here():
    actual = {
        (method.upper(), path)
        for path, operations in app.openapi()["paths"].items()
        if path.startswith("/admin")
        for method in operations
    }
    assert actual == {(method, path) for method, path, _ in ADMIN_ENDPOINTS}


@pytest.mark.parametrize("role", ["operator", "engineer"])
@pytest.mark.parametrize(("method", "path", "body"), ADMIN_ENDPOINTS)
def test_non_admins_are_refused_and_audited(db, role, method, path, body):
    client, user_id = signed_in(db, role)

    assert call(client, method, path, body, user_id).status_code == 403

    entry = db.scalars(select(AuditEntry).where(AuditEntry.action == "permission.check")).one()
    assert (entry.outcome, entry.actor_id) == ("denied", str(user_id))


@pytest.mark.parametrize(("method", "path", "body"), ADMIN_ENDPOINTS)
def test_anonymous_is_refused(db, method, path, body):
    client = TestClient(app, base_url="https://testserver")

    assert call(client, method, path, body).status_code == 401


def test_admin_creates_assigns_and_disables_a_user(db):
    admin, admin_id = signed_in(db, "admin")

    created = admin.post("/admin/users", json=NEW_USER)
    assert created.status_code == 201
    assert "password" not in created.text
    user_id = created.json()["id"]

    machines = {"machine_ids": ["compressor-001"]}
    assert admin.put(f"/admin/users/{user_id}/machines", json=machines).status_code == 204
    listed = {u["id"]: u for u in admin.get("/admin/users").json()}
    assert listed[user_id]["machine_ids"] == ["compressor-001"]

    operator = TestClient(app, base_url="https://testserver")
    operator.post("/auth/login", json={"email": NEW_USER["email"], "password": PASSWORD})
    assert operator.get("/auth/me").status_code == 200

    assert admin.patch(f"/admin/users/{user_id}", json={"is_active": False}).status_code == 204
    assert admin.patch(f"/admin/users/{user_id}", json={"is_active": True}).status_code == 204
    # Enabling again must not bring the old session back.
    assert operator.get("/auth/me").status_code == 401

    trail = admin.get("/admin/audit").json()
    done = {(e["action"], e["actor_id"], e["resource_id"]) for e in trail}
    for action in ("user.create", "user.set_machines", "user.disable", "user.enable"):
        assert (action, str(admin_id), str(user_id)) in done


def test_role_change_applies_to_an_existing_session(db):
    admin, _ = signed_in(db, "admin")
    second, second_id = signed_in(db, "admin", name="second")
    assert second.get("/admin/users").status_code == 200

    assert admin.patch(f"/admin/users/{second_id}", json={"role": "engineer"}).status_code == 204

    assert second.get("/admin/users").status_code == 403


@pytest.mark.parametrize("change", [{"role": "operator"}, {"is_active": False}])
def test_last_admin_cannot_be_removed(db, change):
    admin, admin_id = signed_in(db, "admin")

    response = admin.patch(f"/admin/users/{admin_id}", json=change)

    assert response.status_code == 400
    assert admin.get("/admin/users").status_code == 200


def test_bad_input_is_rejected(db):
    admin, admin_id = signed_in(db, "admin")
    unknown = {"machine_ids": ["compressor-999"]}

    assert admin.put(f"/admin/users/{admin_id}/machines", json=unknown).status_code == 400
    assert admin.patch("/admin/users/999999", json={"is_active": False}).status_code == 404
    assert admin.patch(f"/admin/users/{admin_id}", json={"email": "x@y.zz"}).status_code == 422
    assert admin.post("/admin/users", json=NEW_USER | {"role": "root"}).status_code == 422
    assert admin.get("/admin/audit?limit=100000").status_code == 422


def test_audit_pages_do_not_overlap(db):
    admin, _ = signed_in(db, "admin")
    admin.post("/admin/users", json=NEW_USER)

    first = admin.get("/admin/audit?limit=2").json()
    second = admin.get(f"/admin/audit?limit=2&before_id={first[-1]['id']}").json()

    assert first[0]["id"] > first[1]["id"] > second[0]["id"]
