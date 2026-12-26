import json
import math
import uuid
from copy import deepcopy

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import MAX_INGEST_BODY, app
from app.modules.audit.models import AuditEntry
from app.modules.identity import service, service_credentials
from app.modules.identity.models import ServiceCredential
from app.modules.telemetry.models import InboxEvent, RejectedEvent

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]

RUN = uuid.uuid4()


def make_event(seconds: int = 0, **changes) -> dict:
    event = {
        "schema_version": 1,
        "event_id": str(uuid.uuid4()),
        "machine_id": "compressor-001",
        "source": "replay:metropt3",
        "replay_run_id": str(RUN),
        "event_time": f"2020-02-01T00:00:{seconds:02d}Z",
        "readings": {
            "tp2_bar": -0.012,
            "tp3_bar": 9.358,
            "h1_bar": 9.34,
            "dv_pressure_bar": -0.024,
            "reservoirs_bar": 9.358,
            "motor_current_a": 0.04,
            "oil_temperature_c": 53.6,
        },
        "signals": {
            "comp": True,
            "dv_electric": False,
            "towers": True,
            "mpg": True,
            "lps": False,
            "pressure_switch": True,
            "oil_level": True,
            "caudal_impulses": True,
        },
    }
    for path, value in changes.items():
        target = event
        *parents, last = path.split("__")
        for part in parents:
            target = target[part]
        if value is DELETE:
            del target[last]
        else:
            target[last] = value
    return event


DELETE = object()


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


@pytest.fixture
def key(db):
    created = service_credentials.create(db, name="replayer", scope="ingest")
    db.commit()
    return created


@pytest.fixture
def client():
    return TestClient(app, base_url="https://testserver")


def post(client, events, key=None):
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = f"Bearer {key}"
    # Encoded here, not by the test client, so NaN and Infinity can be sent like a faulty client.
    return client.post("/ingest/events", content=json.dumps({"events": events}), headers=headers)


def test_valid_batch_is_queued(db, client, key):
    response = post(client, [make_event(0), make_event(10), make_event(20)], key)

    assert response.status_code == 202
    assert response.json() == {"accepted": 3, "rejected": 0, "rejections": []}
    rows = db.scalars(select(InboxEvent).order_by(InboxEvent.id)).all()
    credential = db.scalars(select(ServiceCredential)).one()
    assert [r.credential_id for r in rows] == [credential.id] * 3
    assert rows[1].payload["event_time"] == "2020-02-01T00:00:10Z"
    assert rows[0].payload["signals"]["comp"] is True
    db.refresh(credential)
    assert credential.last_used_at is not None


def test_event_time_is_stored_in_utc(db, client, key):
    post(client, [make_event(event_time="2020-02-01T05:00:00+05:00")], key)

    assert db.scalars(select(InboxEvent)).one().payload["event_time"] == "2020-02-01T00:00:00Z"


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        ({"unexpected": 1}, "unexpected: Extra inputs are not permitted"),
        ({"readings__tp2_bar": math.nan}, "readings.tp2_bar"),
        ({"readings__tp2_bar": math.inf}, "readings.tp2_bar"),
        ({"readings__tp2_bar": "1.5"}, "readings.tp2_bar"),
        ({"readings__tp2_bar": True}, "readings.tp2_bar"),
        ({"readings__extra_sensor": 1.0}, "readings.extra_sensor"),
        ({"signals__comp": DELETE}, "signals.comp: Field required"),
        ({"signals__comp": 1}, "signals.comp"),
        ({"event_time": "2020-02-01T00:00:00"}, "event_time"),
        ({"schema_version": 2}, "schema_version"),
        ({"source": "live:plc"}, "source"),
        ({"machine_id": "compressor-999"}, "machine_id: unknown machine"),
    ],
)
def test_invalid_event_is_rejected_with_reason(db, client, key, changes, expected):
    response = post(client, [make_event(0), make_event(10, **changes)], key)

    assert response.status_code == 202
    body = response.json()
    assert (body["accepted"], body["rejected"]) == (1, 1)
    assert body["rejections"][0]["index"] == 1
    assert expected in body["rejections"][0]["reason"]
    assert len(db.scalars(select(InboxEvent)).all()) == 1
    rejected = db.scalars(select(RejectedEvent)).one()
    assert expected in rejected.reason
    assert rejected.payload.startswith("{")


def test_event_that_is_not_an_object_is_rejected(db, client, key):
    body = post(client, [5], key).json()

    assert (body["accepted"], body["rejected"]) == (0, 1)
    assert db.scalars(select(RejectedEvent)).one().payload == "5"


@pytest.mark.parametrize("count", [0, 1001])
def test_batch_size_is_limited(db, client, key, count):
    response = post(client, [make_event()] * count, key)

    assert response.status_code == 422
    assert db.scalars(select(InboxEvent)).all() == []


def test_large_body_is_refused_before_reading(client, key):
    body = json.dumps({"events": ["x" * (MAX_INGEST_BODY + 1)]})
    response = client.post(
        "/ingest/events",
        content=body,
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )

    assert response.status_code == 413


def test_body_without_length_is_refused(client, key):
    def chunks():
        yield json.dumps({"events": [make_event()]}).encode()

    response = client.post(
        "/ingest/events",
        content=chunks(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )

    assert response.status_code == 411


@pytest.mark.parametrize(
    "authorization",
    [None, "Bearer wrong-key", "Basic dXNlcjpwYXNz", "Bearer "],
)
def test_missing_or_wrong_key_is_refused_and_audited(db, client, key, authorization):
    headers = {"Authorization": authorization} if authorization else {}
    response = client.post("/ingest/events", json={"events": [make_event()]}, headers=headers)

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
    entry = db.scalars(select(AuditEntry).where(AuditEntry.action == "auth.access")).one()
    assert (entry.outcome, entry.resource_id) == ("denied", "POST /ingest/events")
    assert db.scalars(select(InboxEvent)).all() == []


def test_revoked_key_is_refused(db, client, key):
    assert service_credentials.revoke(db, name="replayer")
    db.commit()

    assert post(client, [make_event()], key).status_code == 401


def test_signed_in_admin_cannot_ingest_without_a_key(db, client):
    service.create_user(
        db,
        email="admin@example.com",
        display_name="Admin",
        password="a-long-test-password",
        role="admin",
        actor_type="cli",
    )
    db.commit()
    login = {"email": "admin@example.com", "password": "a-long-test-password"}
    assert client.post("/auth/login", json=login).is_success
    client.headers["X-CSRF-Token"] = client.cookies["forgesight_csrf"]

    assert post(client, [make_event()]).status_code == 401


def test_ingest_key_does_not_open_admin_endpoints(client, key):
    response = client.get("/admin/users", headers={"Authorization": f"Bearer {key}"})

    assert response.status_code == 401


def test_key_is_stored_only_as_a_hash_and_creation_is_audited(db, key):
    credential = db.scalars(select(ServiceCredential)).one()

    assert key.startswith("fs_ingest_")
    assert key not in credential.key_hash
    assert len(credential.key_hash) == 64
    entry = db.scalars(select(AuditEntry).where(AuditEntry.action == "credential.create")).one()
    assert entry.resource_id == str(credential.id)


def test_duplicate_credential_name_is_refused(db, key):
    with pytest.raises(ValueError, match="already exists"):
        service_credentials.create(db, name="replayer", scope="ingest")


def test_same_event_twice_is_queued_twice_for_the_worker_to_deduplicate(db, client, key):
    event = make_event()
    assert post(client, [event, deepcopy(event)], key).json()["accepted"] == 2
    assert len(db.scalars(select(InboxEvent)).all()) == 2
