import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import app
from app.modules.detection import model
from app.modules.detection.models import WindowScore
from tests.test_alerts import FIVE, MACHINE, T0, add_alert, assigned
from tests.test_machines import add_readings
from tests.test_tickets import add_investigation, create
from tests.users import signed_in

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]

NOTHING = {
    "readings_checked": 0,
    "checked_from": None,
    "checked_to": None,
    "alerts": {"new": 0, "acknowledged": 0, "resolved": 0},
    "active_alerts": 0,
    "investigations": 0,
    "tickets": {"open": 0, "in_progress": 0, "done": 0, "cancelled": 0},
}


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


def add_scores(db, run, windows, *, version="detectors-v1"):
    for i in range(windows):
        db.add(
            WindowScore(
                machine_id=MACHINE,
                replay_run_id=run,
                model_version=version,
                window_start=T0 + i * FIVE,
                row_count=30,
                features={},
                rule_score=0.1,
                forest_score=0.5,
            )
        )
    db.commit()


def test_overview_counts_the_latest_run_and_peoples_work(db):
    engineer, user_id = assigned(db, "engineer")
    old_run, run = uuid.uuid4(), uuid.uuid4()
    add_readings(db, old_run, [0], received=datetime.now(UTC) - timedelta(hours=1))
    add_readings(db, run, [0])
    add_scores(db, old_run, 7)
    add_scores(db, run, 3)
    add_scores(db, run, 5, version="detectors-v0")  # another model's scores count for nothing
    add_alert(db, old_run)
    add_alert(db, run)
    seen = add_alert(db, run, minutes=60)
    closed = add_alert(db, run, minutes=120)
    assert engineer.post(f"/alerts/{seen}/acknowledge").is_success
    resolution = {"outcome": "no_fault_found", "note": "Nothing wrong."}
    assert engineer.post(f"/alerts/{closed}/resolve", json=resolution).is_success
    ticket = create(engineer, add_investigation(db, user_id)).json()["id"]
    create(engineer, add_investigation(db, user_id, minutes=5))
    add_investigation(db, user_id, minutes=10)
    assert engineer.patch(f"/tickets/{ticket}", json={"status": "done"}).is_success

    body = engineer.get("/overview").json()

    checked = [datetime.fromisoformat(body.pop(key)) for key in ("checked_from", "checked_to")]
    assert checked == [T0, T0 + 3 * FIVE]
    assert body == {
        "readings_checked": 90,
        "alerts": {"new": 1, "acknowledged": 1, "resolved": 1},
        "active_alerts": 3,
        "investigations": 3,
        "tickets": {"open": 1, "in_progress": 0, "done": 1, "cancelled": 0},
    }


def test_overview_counts_nothing_on_machines_the_user_may_not_see(db):
    _, user_id = assigned(db, "engineer")
    run = uuid.uuid4()
    add_readings(db, run, [0])
    add_scores(db, run, 2)
    add_alert(db, run)
    create(signed_in(db, "admin")[0], add_investigation(db, user_id))
    operator, _ = signed_in(db, "operator")  # no machine assigned

    assert operator.get("/overview").json() == NOTHING


def test_overview_before_any_data(db):
    admin, _ = signed_in(db, "admin")
    assert admin.get("/overview").json() == NOTHING


def test_february_reference_values_are_the_models(db):
    operator, _ = signed_in(db, "operator")
    detectors = model.current()
    assert operator.get("/detection/february").json() == {
        "load_share_median": detectors.medians["load_fraction_1h"],
        "load_share_high": detectors.limits["load_fraction_1h"].high,
        "oil_max_high_c": detectors.limits["oil_temperature_max"].high,
        "reservoirs_min_low_bar": detectors.limits["reservoirs_min"].low,
    }


def test_february_reference_values_are_null_without_a_model(db, monkeypatch):
    operator, _ = signed_in(db, "operator")
    monkeypatch.setattr(model, "current", lambda: None)
    response = operator.get("/detection/february")
    assert (response.status_code, response.json()) == (200, None)


@pytest.mark.parametrize("path", ["/overview", "/detection/february"])
def test_signed_out_request_is_refused(db, path):
    assert TestClient(app, base_url="https://testserver").get(path).status_code == 401
