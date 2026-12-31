import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import insert, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import app
from app.modules.assets import service as assets
from app.modules.audit.models import AuditEntry
from app.modules.telemetry.models import Reading
from app.modules.telemetry.queries import MEASUREMENTS, SIGNALS
from tests.users import signed_in

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]

MACHINE = "compressor-001"
T0 = datetime(2020, 2, 1, tzinfo=UTC)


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
def admin(db):
    return signed_in(db, "admin")[0]


def add_readings(db, run, seconds, *, received=None):
    """Readings at T0 + each second; every measurement equals seconds / 10."""
    rows = []
    for s in seconds:
        row = {
            "machine_id": MACHINE,
            "replay_run_id": run,
            "event_time": T0 + timedelta(seconds=s),
            "event_id": uuid.uuid4(),
            "source": "replay:metropt3",
            **{name: s / 10 for name in MEASUREMENTS},
            **{name: s % 20 == 0 for name in SIGNALS},
        }
        if received:
            row["ingested_at"] = received
        rows.append(row)
    db.execute(insert(Reading), rows)
    db.commit()


def ago(**kwargs) -> datetime:
    return datetime.now(UTC) - timedelta(**kwargs)


def test_operator_sees_only_assigned_machines(db):
    client, user_id = signed_in(db, "operator")
    assert client.get("/machines").json() == []

    assets.set_assignments(db, user_id, [MACHINE])
    db.commit()

    assert [m["id"] for m in client.get("/machines").json()] == [MACHINE]


def test_admin_sees_every_machine_without_assignments(admin):
    assert MACHINE in [m["id"] for m in admin.get("/machines").json()]


@pytest.mark.parametrize("path", ["/machines", f"/machines/{MACHINE}/latest"])
def test_signed_out_request_is_refused(db, path):
    assert TestClient(app, base_url="https://testserver").get(path).status_code == 401


@pytest.mark.parametrize("endpoint", ["latest", "series", "readings?after=2020-01-01T00:00:00Z"])
def test_unassigned_machine_looks_missing_and_is_audited(db, endpoint):
    add_readings(db, uuid.uuid4(), [0])
    client, user_id = signed_in(db, "engineer")

    response = client.get(f"/machines/{MACHINE}/{endpoint}")

    assert response.status_code == 404
    entry = db.scalars(select(AuditEntry).where(AuditEntry.action == "machine.view")).one()
    assert (entry.outcome, entry.actor_id, entry.resource_id) == ("denied", str(user_id), MACHINE)


def test_unknown_machine_is_not_found_even_for_admin(admin):
    assert admin.get("/machines/compressor-999/latest").status_code == 404


def test_before_any_data_latest_and_series_are_null_and_machine_is_stale(admin):
    assert admin.get(f"/machines/{MACHINE}/latest").json() is None
    assert admin.get(f"/machines/{MACHINE}/series").json() is None
    machine = next(m for m in admin.get("/machines").json() if m["id"] == MACHINE)
    assert (machine["last_received_at"], machine["stale"]) == (None, True)


def test_latest_comes_from_the_run_that_is_receiving_readings(db, admin):
    old_run, new_run = uuid.uuid4(), uuid.uuid4()
    add_readings(db, old_run, [0, 10, 500], received=ago(hours=1))
    add_readings(db, new_run, [0, 10, 20])

    body = admin.get(f"/machines/{MACHINE}/latest").json()

    assert body["replay_run_id"] == str(new_run)
    assert datetime.fromisoformat(body["event_time"]) == T0 + timedelta(seconds=20)
    assert body["readings"]["tp2_bar"] == 2.0
    assert set(body["readings"]) == set(MEASUREMENTS)
    assert body["signals"]["comp"] is True
    assert set(body["signals"]) == set(SIGNALS)
    assert body["stale"] is False
    machine = next(m for m in admin.get("/machines").json() if m["id"] == MACHINE)
    assert machine["stale"] is False


def test_without_arrivals_the_run_that_reaches_furthest_is_shown(db, admin):
    first, whole, demo = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    add_readings(db, first, [0, 500], received=ago(hours=3))
    add_readings(db, whole, [0, 500], received=ago(hours=2))
    add_readings(db, demo, [0, 20], received=ago(minutes=10))

    # Of two that reach equally far, the one received later.
    for path in ("latest", "series"):
        body = admin.get(f"/machines/{MACHINE}/{path}").json()
        assert body["replay_run_id"] == str(whole), path


def test_arrivals_are_what_came_after_a_time_oldest_first(db, admin):
    add_readings(db, uuid.uuid4(), [0, 10, 20, 30, 40], received=ago(hours=1))
    run = uuid.uuid4()
    add_readings(db, run, [20, 0, 10, 30])

    def after(seconds):
        params = {"after": (T0 + timedelta(seconds=seconds)).isoformat()}
        return admin.get(f"/machines/{MACHINE}/readings", params=params).json()

    body = after(10)
    assert [r["readings"]["tp2_bar"] for r in body] == [2.0, 3.0]
    assert {r["replay_run_id"] for r in body} == {str(run)}
    assert body[0]["signals"]["comp"] is True
    assert after(30) == []


def test_arrivals_are_limited_to_the_newest(db, admin):
    add_readings(db, uuid.uuid4(), range(0, 5000, 10))

    params = {"after": T0.isoformat()}
    body = admin.get(f"/machines/{MACHINE}/readings", params=params).json()

    assert len(body) == 400
    assert body[-1]["readings"]["tp2_bar"] == 499.0


def test_arrivals_before_any_data_and_without_a_time(admin):
    path = f"/machines/{MACHINE}/readings"
    assert admin.get(path, params={"after": T0.isoformat()}).json() == []
    assert admin.get(path).status_code == 422


def test_data_is_stale_when_nothing_arrived_recently(db, admin):
    add_readings(db, uuid.uuid4(), [0, 10], received=ago(minutes=10))

    assert admin.get(f"/machines/{MACHINE}/latest").json()["stale"] is True
    machine = next(m for m in admin.get("/machines").json() if m["id"] == MACHINE)
    assert machine["stale"] is True


def test_series_has_min_max_average_per_bucket_and_empty_buckets_for_gaps(db, admin):
    add_readings(db, uuid.uuid4(), [0, 10, 20, 60, 70])
    params = {
        "start": T0.isoformat(),
        "end": (T0 + timedelta(seconds=300)).isoformat(),
        "buckets": 10,
    }

    body = admin.get(f"/machines/{MACHINE}/series", params=params).json()

    assert body["bucket_seconds"] == 30
    assert len(body["buckets"]) == 11
    first, gap, third = body["buckets"][:3]
    assert first["count"] == 3
    assert first["readings"]["tp2_bar"] == {"min": 0.0, "max": 2.0, "avg": 1.0}
    # Active at 0 s and 20 s, not at 10 s.
    assert first["signals"] == {name: pytest.approx(2 / 3) for name in SIGNALS}
    assert (gap["count"], gap["readings"], gap["signals"]) == (0, None, None)
    assert datetime.fromisoformat(gap["time"]) == T0 + timedelta(seconds=30)
    assert third["readings"]["motor_current_a"] == {"min": 6.0, "max": 7.0, "avg": 6.5}
    assert all(b["readings"] is None for b in body["buckets"][3:])


def test_series_defaults_to_the_last_day_of_the_latest_run(db, admin):
    two_days = 2 * 24 * 3600
    add_readings(db, uuid.uuid4(), [0, two_days - 10, two_days], received=ago(hours=1))
    new_run = uuid.uuid4()
    add_readings(db, new_run, [0, two_days])

    body = admin.get(f"/machines/{MACHINE}/series").json()

    assert body["replay_run_id"] == str(new_run)
    assert datetime.fromisoformat(body["end"]) == T0 + timedelta(seconds=two_days)
    assert datetime.fromisoformat(body["start"]) == T0 + timedelta(days=1)
    # Only the new run's last reading falls in the window.
    assert sum(b["count"] for b in body["buckets"]) == 1
    assert len(body["buckets"]) <= 301


def test_series_of_a_run_that_is_not_the_one_shown(db, admin):
    old_run = uuid.uuid4()
    add_readings(db, old_run, [0, 10, 20], received=ago(hours=1))
    add_readings(db, uuid.uuid4(), [0])
    path = f"/machines/{MACHINE}/series"

    body = admin.get(path, params={"run": str(old_run)}).json()

    assert body["replay_run_id"] == str(old_run)
    assert sum(b["count"] for b in body["buckets"]) == 3
    assert admin.get(path, params={"run": str(uuid.uuid4())}).json() is None


def test_series_without_a_range_covers_the_requested_hours(db, admin):
    add_readings(db, uuid.uuid4(), [0, 3000, 7200])

    body = admin.get(f"/machines/{MACHINE}/series", params={"hours": 1}).json()

    assert datetime.fromisoformat(body["start"]) == T0 + timedelta(hours=1)
    assert sum(b["count"] for b in body["buckets"]) == 1


@pytest.mark.parametrize(
    "params",
    [
        {"start": "2020-02-02T00:00:00Z", "end": "2020-02-01T00:00:00Z"},
        {"start": "2020-02-01T00:00:00Z", "end": "2020-02-01T00:00:00Z"},
        {"start": "2020-01-01T00:00:00Z", "end": "2020-05-01T00:00:00Z"},
        {"start": "2020-02-01T00:00:00Z"},
        {"start": "2020-02-01T00:00:00", "end": "2020-02-02T00:00:00"},
        {"buckets": 5},
        {"buckets": 5000},
        {"hours": 0},
        {"hours": 3000},
    ],
)
def test_series_refuses_bad_ranges(admin, params):
    assert admin.get(f"/machines/{MACHINE}/series", params=params).status_code == 422
