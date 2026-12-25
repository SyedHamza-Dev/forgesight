"""Integration tests against a throwaway database next to the development one."""

import pytest
from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from sqlalchemy import select, text
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from app.db import Base
from app.modules.assets.models import Machine
from app.modules.audit.models import AuditEntry
from app.modules.identity import service as identity

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]


def test_models_match_migrations(engines):
    owner, _ = engines
    with owner.connect() as connection:
        assert compare_metadata(MigrationContext.configure(connection), Base.metadata) == []


def test_compressor_is_seeded(engines):
    _, app = engines
    with Session(app) as db:
        assert db.scalars(select(Machine.id)).all() == ["compressor-001"]


def test_create_user_hashes_password_and_audits(engines):
    _, app = engines
    password = "a-long-test-password"
    with Session(app) as db:
        user = identity.create_user(
            db,
            email="  Admin@Example.com ",
            display_name="Test Admin",
            password=password,
            role="admin",
            actor_type="cli",
        )
        db.commit()

        assert user.email == "admin@example.com"
        assert user.password_hash.startswith("$argon2id$")
        assert password not in user.password_hash
        entry = db.scalars(select(AuditEntry)).one()
        assert (entry.action, entry.resource_id) == ("user.create", str(user.id))


@pytest.mark.parametrize(
    "changes",
    [{"password": "short"}, {"email": "not-an-email"}, {"role": "root"}, {"display_name": " "}],
)
def test_create_user_rejects_invalid_input(engines, changes):
    _, app = engines
    fields = {
        "email": "other@example.com",
        "display_name": "Other",
        "password": "a-long-test-password",
        "role": "operator",
        "actor_type": "cli",
    } | changes
    with Session(app) as db, pytest.raises(ValueError):
        identity.create_user(db, **fields)


@pytest.mark.parametrize(
    "statement",
    [
        "UPDATE audit_log SET outcome = 'allowed'",
        "DELETE FROM audit_log",
        "TRUNCATE audit_log",
        "DROP TABLE audit_log",
    ],
)
def test_application_role_cannot_rewrite_audit_log(engines, statement):
    _, app = engines
    with app.connect() as connection, pytest.raises(ProgrammingError) as error:
        connection.execute(text(statement))
    assert error.value.orig.sqlstate == "42501"  # insufficient_privilege
