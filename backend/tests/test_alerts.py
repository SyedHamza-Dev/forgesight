import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import app
from app.modules.alerts.models import Alert
from app.modules.assets import service as assets
from app.modules.audit.models import AuditEntry
from app.modules.detection import model
from app.modules.detection.models import WindowScore
from tests.test_machines import add_readings
from tests.users import signed_in

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]

MACHINE = "compressor-001"
T0 = datetime(2020, 3, 6, 22, 0, tzinfo=UTC)
FIVE = timedelta(minutes=5)
DETECTORS = model.current()
RESOLUTION = {"outcome": "no_fault_found", "note": "Start-up after a stop; pressure recovered."}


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


def add_alert(db, run, *, detector="rule_baseline", minutes=0, **review) -> int:
    alert = Alert(
        machine_id=MACHINE,
        replay_run_id=run,
        model_version="detectors-v1",
        detector=detector,
        threshold=DETECTORS.thresholds[detector],
        started_at=T0 + timedelta(minutes=minutes),
        raised_at=T0 + timedelta(minutes=minutes + 15),
        ended_at=T0 + timedelta(minutes=minutes + 20),
        cleared_at=None,
        peak_score=6.4,
        **review,
    )
    db.add(alert)
    db.commit()
    return alert.id


@pytest.fixture
def run(db):
    """A replay run with readings, so it is the machine's latest."""
    run_id = uuid.uuid4()
    add_readings(db, run_id, [0])
    return run_id


def assigned(db, role, name=None):
    client, user_id = signed_in(db, role, name)
    assets.set_assignments(db, user_id, [MACHINE])
    db.commit()
    return client, user_id


def audit_entries(db, action):
    query = select(AuditEntry).where(AuditEntry.action == action).order_by(AuditEntry.id)
    return db.scalars(query).all()


def test_list_shows_alerts_of_the_latest_run_newest_first(db, run):
    old_run = uuid.uuid4()
    add_readings(db, old_run, [0], received=datetime.now(UTC) - timedelta(hours=1))
    add_alert(db, old_run)
    first = add_alert(db, run)
    second = add_alert(db, run, detector="isolation_forest")
    client, _ = assigned(db, "operator")

    body = client.get("/alerts").json()

    assert [a["id"] for a in body] == [second, first]
    assert body[1]["status"] == "new"
    assert body[1]["active"] is True
    assert body[1]["replay_run_id"] == str(run)


def test_operator_without_the_machine_sees_no_alerts_and_gets_404(db, run):
    alert_id = add_alert(db, run)
    client, user_id = signed_in(db, "operator")

    assert client.get("/alerts").json() == []
    assert client.get(f"/alerts/{alert_id}").status_code == 404
    assert client.get("/alerts/999999").status_code == 404
    assert client.get("/alerts", params={"machine_id": MACHINE}).status_code == 404

    denied = audit_entries(db, "alert.view")
    assert [(e.outcome, e.actor_id, e.resource_id) for e in denied] == [
        ("denied", str(user_id), str(alert_id)),
        ("denied", str(user_id), "999999"),
    ]
    assert audit_entries(db, "machine.view")[0].resource_id == MACHINE


def test_operator_acknowledges_but_cannot_resolve(db, run):
    alert_id = add_alert(db, run)
    client, user_id = assigned(db, "operator")

    acknowledged = client.post(f"/alerts/{alert_id}/acknowledge")
    assert acknowledged.status_code == 200
    body = acknowledged.json()
    assert body["status"] == "acknowledged"
    assert body["review"]["acknowledged_by"] == "operator"

    assert client.post(f"/alerts/{alert_id}/resolve", json=RESOLUTION).status_code == 403
    denied = audit_entries(db, "permission.check")[0]
    assert (denied.outcome, denied.resource_id) == ("denied", "alerts.resolve")
    allowed = audit_entries(db, "alert.acknowledge")[0]
    assert (allowed.outcome, allowed.actor_id, allowed.resource_id) == (
        "allowed",
        str(user_id),
        str(alert_id),
    )


def test_engineer_resolves_with_outcome_and_note_once(db, run):
    alert_id = add_alert(db, run)
    client, _ = assigned(db, "engineer")

    resolved = client.post(f"/alerts/{alert_id}/resolve", json=RESOLUTION)

    assert resolved.status_code == 200
    review = resolved.json()["review"]
    assert (review["outcome"], review["note"], review["resolved_by"]) == (
        "no_fault_found",
        RESOLUTION["note"],
        "engineer",
    )
    assert resolved.json()["status"] == "resolved"
    assert client.post(f"/alerts/{alert_id}/resolve", json=RESOLUTION).status_code == 409
    assert client.post(f"/alerts/{alert_id}/acknowledge").status_code == 409
    outcomes = [e.outcome for e in audit_entries(db, "alert.resolve")]
    assert outcomes == ["allowed", "failed"]
    assert [a["id"] for a in client.get("/alerts", params={"status": "resolved"}).json()] == [
        alert_id
    ]
    assert client.get("/alerts", params={"status": "new"}).json() == []


def test_acknowledging_twice_is_a_conflict(db, run):
    alert_id = add_alert(db, run)
    client, _ = assigned(db, "operator")
    assert client.post(f"/alerts/{alert_id}/acknowledge").status_code == 200
    assert client.post(f"/alerts/{alert_id}/acknowledge").status_code == 409


@pytest.mark.parametrize(
    "body",
    [
        {"outcome": "fixed", "note": "x"},
        {"outcome": "fault_found", "note": ""},
        {"outcome": "fault_found", "note": "   "},
        {"outcome": "fault_found", "note": "x" * 2001},
        {"outcome": "fault_found"},
    ],
)
def test_resolve_refuses_a_bad_outcome_or_note(db, run, body):
    alert_id = add_alert(db, run)
    client, _ = assigned(db, "engineer")
    assert client.post(f"/alerts/{alert_id}/resolve", json=body).status_code == 422
    assert db.get(Alert, alert_id).resolved_at is None


def test_changes_need_the_csrf_token(db, run):
    alert_id = add_alert(db, run)
    client, _ = assigned(db, "admin")
    del client.headers["X-CSRF-Token"]
    assert client.post(f"/alerts/{alert_id}/acknowledge").status_code == 403
    assert client.post(f"/alerts/{alert_id}/resolve", json=RESOLUTION).status_code == 403


@pytest.mark.parametrize("path", ["/alerts", "/alerts/1"])
def test_signed_out_request_is_refused(db, path):
    assert TestClient(app, base_url="https://testserver").get(path).status_code == 401


def test_detail_has_window_scores_and_features_outside_the_envelope(db, run):
    alert_id = add_alert(db, run)
    normal = dict(DETECTORS.medians)
    hot = normal | {"oil_temperature_mean": 80.0, "oil_temperature_max": 81.0}
    # From 90 minutes before the alert to 90 after; the detail shows one hour either side.
    for i in range(-18, 22):
        start = T0 + i * FIVE
        features = hot if i == 2 else normal
        db.add(
            WindowScore(
                machine_id=MACHINE,
                replay_run_id=run,
                model_version="detectors-v1",
                window_start=start,
                row_count=30,
                features=features,
                rule_score=6.4 if i == 2 else 0.1,
                forest_score=0.7,
            )
        )
    db.commit()
    client, _ = assigned(db, "operator")

    body = client.get(f"/alerts/{alert_id}").json()

    starts = [datetime.fromisoformat(w["window_start"]) for w in body["windows"]]
    assert starts[0] == T0 - timedelta(hours=1)
    assert starts[-1] == T0 + timedelta(minutes=75)
    assert body["thresholds"] == DETECTORS.thresholds
    peak = body["peak_window"]
    assert datetime.fromisoformat(peak["window_start"]) == T0 + 2 * FIVE
    limits = DETECTORS.limits
    assert peak["outside_envelope"] == [
        {
            "feature": name,
            "value": hot[name],
            "low": limits[name].low,
            "high": limits[name].high,
        }
        for name in ("oil_temperature_mean", "oil_temperature_max")
    ]
