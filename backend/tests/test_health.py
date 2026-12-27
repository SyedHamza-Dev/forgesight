from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import main
from app.db import get_db
from app.modules.identity import service_credentials
from app.modules.identity.models import ServiceCredential
from app.modules.telemetry import queries
from app.modules.telemetry.contract import TelemetryEvent
from app.modules.telemetry.processing import record_heartbeat
from app.modules.telemetry.publisher import InboxPublisher
from tests.events import make_event

client = TestClient(main.app)


def test_health_reports_database_up(monkeypatch):
    monkeypatch.setattr(main, "database_is_up", lambda: True)
    empty = queries.PipelineState(inbox_pending=0, worker_last_run_at=None)
    monkeypatch.setattr(queries, "pipeline_state", lambda db: empty)

    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "database": "ok",
        "inbox_pending": 0,
        "worker_last_run_at": None,
        "detection": None,
    }


def test_health_reports_database_down(monkeypatch):
    monkeypatch.setattr(main, "database_is_up", lambda: False)

    response = client.get("/health")

    assert response.status_code == 503
    assert response.json() == {"status": "degraded", "database": "unavailable"}


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_health_shows_pending_events_and_the_workers_last_run(engines):
    _, app_engine = engines

    def test_db():
        with Session(app_engine) as session:
            yield session

    with Session(app_engine) as db:
        service_credentials.create(db, name="replayer", scope="ingest")
        credential_id = db.scalars(select(ServiceCredential.id)).one()
        events = [TelemetryEvent.model_validate(make_event(s)) for s in (0, 10)]
        InboxPublisher(db).publish(events, credential_id=credential_id)
        record_heartbeat(db, "telemetry", 0, "rules_only")
        db.commit()

    main.app.dependency_overrides[get_db] = test_db
    try:
        body = client.get("/health").json()
    finally:
        main.app.dependency_overrides.clear()

    assert body["inbox_pending"] == 2
    assert body["detection"] == "rules_only"
    last_run = datetime.fromisoformat(body["worker_last_run_at"])
    assert datetime.now(UTC) - last_run < timedelta(minutes=1)
