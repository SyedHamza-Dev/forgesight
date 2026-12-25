from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import app
from app.modules.audit.models import AuditEntry
from app.modules.identity import auth, service
from app.modules.identity.models import Session as LoginSession
from app.modules.identity.models import User

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]

EMAIL = "engineer@example.com"
PASSWORD = "a-long-test-password"


@pytest.fixture
def db(engines):
    _, app_engine = engines
    with Session(app_engine) as session:
        service.create_user(
            session,
            email=EMAIL,
            display_name="Test Engineer",
            password=PASSWORD,
            role="engineer",
            actor_type="cli",
        )
        session.commit()
        yield session


@pytest.fixture
def client(engines, db):
    _, app_engine = engines

    def test_db():
        with Session(app_engine) as session:
            yield session

    app.dependency_overrides[get_db] = test_db
    # https, because the cookies are marked Secure.
    yield TestClient(app, base_url="https://testserver")
    app.dependency_overrides.clear()


def log_in(client, email=EMAIL, password=PASSWORD):
    return client.post("/auth/login", json={"email": email, "password": password})


def audited(db, action):
    query = select(AuditEntry.outcome).where(AuditEntry.action == action).order_by(AuditEntry.id)
    return db.scalars(query).all()


def test_login_sets_protected_cookie_and_stores_only_hashes(client, db):
    response = log_in(client, email="  Engineer@Example.com ")

    assert response.status_code == 200
    assert response.json()["role"] == "engineer"
    session_cookie = next(
        h for h in response.headers.get_list("set-cookie") if h.startswith("forgesight_session=")
    ).lower()
    for flag in ("httponly", "secure", "samesite=strict"):
        assert flag in session_cookie
    stored = db.scalars(select(LoginSession)).one()
    assert stored.token_hash != client.cookies["forgesight_session"]
    assert client.get("/auth/me").json()["email"] == EMAIL
    assert audited(db, "auth.login") == ["allowed"]


@pytest.mark.parametrize(
    ("email", "password"), [(EMAIL, "wrong-password-here"), ("nobody@example.com", PASSWORD)]
)
def test_bad_credentials_give_the_same_answer(client, db, email, password):
    response = log_in(client, email, password)

    assert (response.status_code, response.json()) == (401, {"detail": "Wrong email or password."})
    assert "set-cookie" not in response.headers
    assert audited(db, "auth.login") == ["failed"]


def test_disabled_user_cannot_log_in_or_keep_a_session(client, db):
    assert log_in(client).status_code == 200
    db.execute(update(User).values(is_active=False))
    db.commit()

    assert client.get("/auth/me").status_code == 401
    assert log_in(client).status_code == 401


def test_too_many_failures_block_even_the_right_password(client, db):
    for _ in range(auth.MAX_FAILED_LOGINS):
        assert log_in(client, password="wrong-password-here").status_code == 401

    assert log_in(client).status_code == 429
    assert audited(db, "auth.login")[-1] == "denied"


def test_successful_login_resets_the_failure_count(client):
    for _ in range(auth.MAX_FAILED_LOGINS - 1):
        log_in(client, password="wrong-password-here")
    assert log_in(client).status_code == 200

    assert log_in(client, password="wrong-password-here").status_code == 401
    assert log_in(client).status_code == 200


@pytest.mark.parametrize(
    "aged",
    [
        {"expires_at": timedelta(seconds=1)},
        {"last_seen_at": auth.IDLE_TIMEOUT + timedelta(seconds=1)},
    ],
)
def test_old_or_idle_session_is_rejected(client, db, aged):
    log_in(client)
    db.execute(
        update(LoginSession).values({name: datetime.now(UTC) - age for name, age in aged.items()})
    )
    db.commit()

    assert client.get("/auth/me").status_code == 401


def test_logout_needs_csrf_token_and_ends_the_session(client, db):
    log_in(client)
    token = client.cookies["forgesight_session"]

    assert client.post("/auth/logout").status_code == 403
    assert client.post("/auth/logout", headers={"X-CSRF-Token": "wrong"}).status_code == 403
    csrf = client.cookies["forgesight_csrf"]
    assert client.post("/auth/logout", headers={"X-CSRF-Token": csrf}).status_code == 204

    # A copy of the old cookie must be useless too.
    client.cookies.set("forgesight_session", token)
    assert client.get("/auth/me").status_code == 401
    assert audited(db, "auth.logout") == ["allowed"]
    assert audited(db, "auth.access") == ["denied", "denied", "denied"]


def test_request_without_session_is_rejected_and_audited(client, db):
    response = client.get("/auth/me")

    assert response.status_code == 401
    entry = db.scalars(select(AuditEntry).where(AuditEntry.action == "auth.access")).one()
    assert (entry.actor_type, entry.resource_id) == ("anonymous", "GET /auth/me")
    assert entry.request_id == response.headers["x-request-id"]


def test_login_accepts_only_json_and_does_not_echo_input(client):
    # A plain HTML form on another site cannot send JSON.
    form = client.post("/auth/login", data={"email": EMAIL, "password": PASSWORD})
    too_long = log_in(client, password="x" * 500)

    assert form.status_code == 422
    assert PASSWORD not in form.text
    assert too_long.status_code == 422
    assert "xxxx" not in too_long.text
