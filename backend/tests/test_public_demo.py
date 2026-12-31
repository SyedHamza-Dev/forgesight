"""The API as a read-only demonstration on the internet (ADR-0016); off by default."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import cli, public_demo
from app.config import get_settings
from app.db import get_db
from app.main import app
from app.modules.assets.models import MachineAssignment
from app.modules.audit.models import AuditEntry
from app.modules.identity import service, service_credentials
from app.modules.identity.models import ServiceCredential, User

PASSWORD = "a-long-test-password"


@pytest.fixture
def switched_on(monkeypatch):
    monkeypatch.setattr(get_settings(), "public_demo", True)
    monkeypatch.setattr(public_demo, "requests", public_demo.PerMinute(clock=lambda: 0))


@pytest.fixture
def db(engines, clean_tables):
    _, app_engine = engines
    with Session(app_engine) as session:
        service.create_user(
            session,
            email="admin@example.com",
            display_name="Test Admin",
            password=PASSWORD,
            role="admin",
            actor_type="cli",
        )
        service_credentials.create(session, name="replayer", scope="ingest")
        session.commit()
        yield session


@pytest.fixture
def client(engines, db):
    _, app_engine = engines

    def test_db():
        with Session(app_engine) as session:
            yield session

    app.dependency_overrides[get_db] = test_db
    yield TestClient(app, base_url="https://testserver")
    app.dependency_overrides.clear()


@pytest.fixture
def guest(client, db, switched_on):
    public_demo.prepare(db)
    db.commit()
    response = client.post("/auth/guest")
    assert response.status_code == 200
    return client


def csrf(client):
    return {"X-CSRF-Token": client.cookies["forgesight_csrf"]}


def changing_routes():
    """Every route that is not reading, as the running app knows it."""
    return [
        (method, path.replace("{", "").replace("}", ""))
        for path, operations in app.openapi()["paths"].items()
        for method in operations
        if method.upper() not in public_demo.SAFE_METHODS and path not in public_demo.OPEN_PATHS
    ]


@pytest.mark.integration
def test_without_the_switch_there_is_no_guest(client):
    assert client.post("/auth/guest").status_code == 404
    login = client.post("/auth/login", json={"email": "admin@example.com", "password": PASSWORD})
    assert login.json()["read_only"] is False


@pytest.mark.integration
def test_a_guest_sees_the_machines_and_is_told_that_nothing_can_be_changed(guest):
    me = guest.get("/auth/me").json()

    assert (me["display_name"], me["role"], me["read_only"]) == ("Guest", "operator", True)
    assert [m["id"] for m in guest.get("/machines").json()] == ["compressor-001"]
    assert guest.get("/admin/users").status_code == 403


@pytest.mark.integration
def test_nothing_can_be_changed_by_any_route(guest):
    routes = changing_routes()
    assert ("post", "/auth/login") in routes and len(routes) >= 9

    for method, path in routes:
        response = guest.request(method, path, json={}, headers=csrf(guest))
        # Ingestion is closed as if it did not exist.
        assert response.status_code == (404 if path.startswith("/ingest") else 403), path


@pytest.mark.integration
def test_a_guest_may_search_and_leave(guest):
    search = guest.post("/knowledge/search", json={"question": "air leak"}, headers=csrf(guest))
    assert search.status_code == 200
    assert guest.post("/auth/logout", headers=csrf(guest)).status_code == 204
    assert guest.get("/auth/me").status_code == 401


@pytest.mark.integration
def test_preparing_leaves_only_the_guest(db, switched_on):
    public_demo.prepare(db)
    db.commit()
    public_demo.prepare(db)  # again changes nothing
    db.commit()

    assert db.scalars(select(User.email).where(User.is_active)).all() == [public_demo.GUEST_EMAIL]
    assert db.scalar(select(func.count()).select_from(MachineAssignment)) == 1
    assert db.scalars(select(ServiceCredential.revoked_at)).one() is not None


def test_the_command_refuses_a_database_where_people_work(capsys):
    assert cli.main(["prepare-public-demo"]) == 1
    assert "Nothing changed" in capsys.readouterr().err


@pytest.mark.integration
def test_strangers_do_not_fill_the_audit_log(client, db, switched_on):
    before = db.scalar(select(func.count()).select_from(AuditEntry))
    for _ in range(5):
        assert client.get("/machines").status_code == 401
    assert db.scalar(select(func.count()).select_from(AuditEntry)) == before


@pytest.mark.parametrize("path", ["/docs", "/openapi.json", "/health", "/%64ocs", "//health"])
def test_internal_paths_are_closed_to_everyone(switched_on, path):
    assert TestClient(app).get("http://testserver" + path).status_code == 404


def test_a_visitor_is_stopped_at_the_limit_and_others_are_not(switched_on):
    client = TestClient(app)
    answers = [
        client.get("/no-such-path", headers={"Cookie": "forgesight_session=one"}).status_code
        for _ in range(public_demo.VISITOR_LIMIT + 1)
    ]
    assert set(answers[:-1]) == {404} and answers[-1] == 429
    other = client.get("/no-such-path", headers={"Cookie": "forgesight_session=two"})
    assert other.status_code == 404


def test_a_new_cookie_each_time_does_not_pass_the_limit_for_all():
    limit = public_demo.PerMinute(clock=lambda: 0)
    assert all(limit.allows("all", 3) for _ in range(3))
    assert not limit.allows("all", 3)


def test_the_next_minute_starts_again():
    now = [0.0]
    limit = public_demo.PerMinute(clock=lambda: now[0])
    assert limit.allows("a", 1) and not limit.allows("a", 1)
    now[0] = 60.0
    assert limit.allows("a", 1)
