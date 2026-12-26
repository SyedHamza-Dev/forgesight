"""Creates users and signed-in test clients."""

from fastapi.testclient import TestClient

from app.main import app
from app.modules.identity import service

PASSWORD = "a-long-test-password"


def signed_in(db, role, name=None):
    """Create a user and return (client logged in as them, user id)."""
    email = f"{name or role}@example.com"
    user = service.create_user(
        db, email=email, display_name=role, password=PASSWORD, role=role, actor_type="cli"
    )
    db.commit()
    client = TestClient(app, base_url="https://testserver")
    assert client.post("/auth/login", json={"email": email, "password": PASSWORD}).is_success
    client.headers["X-CSRF-Token"] = client.cookies["forgesight_csrf"]
    return client, user.id
