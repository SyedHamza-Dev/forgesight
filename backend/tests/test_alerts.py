import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import insert, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import app
from app.modules.alerts.models import Alert
from app.modules.assets import service as assets
from app.modules.audit.models import AuditEntry
from app.modules.detection import model
from app.modules.detection.models import WindowScore
from app.modules.telemetry.models import Reading
from app.modules.telemetry.queries import MEASUREMENTS, SIGNALS
from tests.test_machines import T0 as READINGS_T0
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


def test_detail_has_plain_facts_measured_over_the_alert(db, run):
    alert_id = add_alert(db, run)  # first to last high window: 22:00 to 22:20
    rows = []
    for i in range(-30, 150):  # 22:00 minus 5 minutes to 22:25, every 10 s
        loaded = i % 4 == 0
        rows.append(
            {
                "machine_id": MACHINE,
                "replay_run_id": run,
                "event_time": T0 + timedelta(seconds=10 * i),
                "event_id": uuid.uuid4(),
                "source": "test",
                **{name: 9.0 for name in MEASUREMENTS},
                "motor_current_a": 5.9 if loaded else 0.04,
                "oil_temperature_c": 60.0 + i / 10,
                "reservoirs_bar": 7.5 if i == 60 else 9.0,
                **{name: False for name in SIGNALS},
                "dv_electric": loaded,
            }
        )
    db.execute(insert(Reading), rows)
    db.commit()
    client, _ = assigned(db, "operator")

    facts = client.get(f"/alerts/{alert_id}").json()["facts"]

    assert facts["readings"] == 120  # only those inside the alert
    assert (facts["load_share"], facts["motor_on_share"]) == (0.25, 0.25)
    assert facts["oil_max_c"] == pytest.approx(60.0 + 119 / 10)
    assert facts["reservoirs_min_bar"] == 7.5
    assert facts["february"] == {
        "load_share_median": DETECTORS.medians["load_fraction_1h"],
        "load_share_high": DETECTORS.limits["load_fraction_1h"].high,
        "oil_max_high_c": DETECTORS.limits["oil_temperature_max"].high,
        "reservoirs_min_low_bar": DETECTORS.limits["reservoirs_min"].low,
    }
    # 25% under load and 71.9 °C are above February's limits, and 7.5 bar is below.
    assert client.get(f"/alerts/{alert_id}").json()["unusual"] == ["load", "oil", "tank"]


@pytest.mark.parametrize(
    ("minutes", "silence"),
    [
        ([-400, -340, 2, 4], (-340, 2)),  # off for hours, on again two minutes into the alert
        ([-400, -350, -30, -25, -20, -15, -10, -5, 0], (-350, -30)),  # it ended half an hour before
        ([-200, *range(-65, 20, 5)], None),  # it ended more than an hour before
        ([*range(-69, 0, 9), 3], None),  # nine minutes are no silence
        ([2, 4, 6], None),  # the run starts here: nobody knows what was before
        ([*range(-60, 5, 5), 18], None),  # a gap during the alert is not one before it
    ],
)
def test_detail_says_when_no_readings_came_before_the_alert(db, minutes, silence):
    run = uuid.uuid4()
    add_readings(db, run, [(T0 - READINGS_T0).total_seconds() + 60 * m for m in minutes])
    alert_id = add_alert(db, run)  # 22:00 to 22:20
    client, _ = assigned(db, "operator")

    found = client.get(f"/alerts/{alert_id}").json()["facts"]["silence_before"]

    times = found and tuple(datetime.fromisoformat(found[end]) for end in ("start", "end"))
    assert times == (silence and tuple(T0 + timedelta(minutes=m) for m in silence))


def add_window(db, run, minutes, features):
    """Scores of the window that starts `minutes` after T0."""
    db.add(
        WindowScore(
            machine_id=MACHINE,
            replay_run_id=run,
            model_version="detectors-v1",
            window_start=T0 + timedelta(minutes=minutes),
            row_count=30,
            features=dict(DETECTORS.medians) | features,
            rule_score=6.4,
            forest_score=0.7,
        )
    )
    db.commit()


def test_list_says_what_was_unusual_during_each_alert(db, run):
    calm = add_alert(db, run)  # 22:00 to 22:20
    leak = add_alert(db, run, minutes=60)
    unknown = add_alert(db, run, minutes=120)  # no window of it was scored
    # A window counts until the alert ends, not after.
    add_window(db, run, 0, {})
    add_window(db, run, 20, {"oil_temperature_max": 90.0})
    # Under load half of the first window and none of the second: a quarter of the alert.
    add_window(db, run, 60, {"dv_electric_fraction": 0.5, "oil_temperature_max": 90.0})
    add_window(db, run, 65, {"dv_electric_fraction": 0.0, "reservoirs_min": 6.0})
    client, _ = assigned(db, "operator")

    unusual = {a["id"]: a["unusual"] for a in client.get("/alerts").json()}

    assert unusual == {calm: [], leak: ["load", "oil", "tank"], unknown: None}


def test_list_says_nothing_about_alerts_of_another_model(db, run):
    alert_id = add_alert(db, run)
    add_window(db, run, 0, {"oil_temperature_max": 90.0})
    db.get(Alert, alert_id).model_version = "detectors-v0"
    client, _ = assigned(db, "operator")
    assert client.get("/alerts").json()[0]["unusual"] is None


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
