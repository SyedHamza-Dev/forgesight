import pytest
from fastapi.testclient import TestClient

from app import main

client = TestClient(main.app)


@pytest.mark.parametrize(
    ("database_up", "code", "body"),
    [
        (True, 200, {"status": "ok", "database": "ok"}),
        (False, 503, {"status": "degraded", "database": "unavailable"}),
    ],
)
def test_health_reports_database_state(monkeypatch, database_up, code, body):
    monkeypatch.setattr(main, "database_is_up", lambda: database_up)

    response = client.get("/health")

    assert response.status_code == code
    assert response.json() == body


@pytest.mark.integration
def test_health_against_real_database():
    response = client.get("/health")

    assert response.status_code == 200
