"""What is refused before any endpoint sees it: large bodies, and internal paths from outside."""

import pytest
from fastapi.testclient import TestClient

from app import main

client = TestClient(main.app)


@pytest.mark.parametrize("path", ["/auth/login", "/tickets", "/alerts/1/resolve", "/no-such-path"])
def test_large_body_is_refused(path):
    response = client.post(path, content=b"x" * (main.MAX_BODY + 1))

    assert response.status_code == 413


def test_body_without_length_is_refused():
    response = client.post("/auth/login", content=iter([b"{}"]))

    assert response.status_code == 411


def test_body_at_the_limit_and_no_body_reach_the_endpoint():
    assert client.post("/no-such-path", content=b"x" * main.MAX_BODY).status_code == 404
    assert client.post("/no-such-path").status_code == 404


INTERNAL = ["/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json", "/%64ocs", "//docs"]


@pytest.mark.parametrize("path", [*INTERNAL, "/health", "/ingest/events"])
def test_internal_paths_are_closed_to_what_the_web_server_forwards(path):
    response = client.get("http://testserver" + path, headers={"X-Forwarded-Host": "localhost"})

    assert response.status_code == 404
    assert response.json() == {"detail": "Not Found"}


@pytest.mark.parametrize("path", ["/openapi.json", "/no-such-path"])
def test_every_answer_says_that_no_page_may_show_it(path):
    headers = client.get(path).headers

    assert headers["X-Content-Type-Options"] == "nosniff"
    assert headers["Content-Security-Policy"] == "frame-ancestors 'none'"


def test_the_api_describes_itself_on_its_own_port():
    assert client.get("/openapi.json").status_code == 200
    assert client.get("/docs").status_code == 200
