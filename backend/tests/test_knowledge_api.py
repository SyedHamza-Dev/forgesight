import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.main import app
from app.modules.audit.models import AuditEntry
from app.modules.knowledge import api, importer, service
from tests.knowledge_fakes import DownEmbedder, FakeEmbedder
from tests.users import signed_in

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]

CAUSES = "possible causes of high oil temperature"
YEARLY = "every year change the oil filter and replace the air intake filter"


@pytest.fixture
def db(engines, monkeypatch):
    _, app_engine = engines

    def test_db():
        with Session(app_engine) as session:
            yield session

    # The fake embedder's scores are word overlap, so its threshold is not the real one.
    monkeypatch.setitem(service.THRESHOLDS, "fake-embed", 0.3)
    app.dependency_overrides[get_db] = test_db
    app.dependency_overrides[api.get_embedder] = FakeEmbedder
    with Session(app_engine) as session:
        importer.import_documents(session, importer.parse_folder(importer.DEMO_DIR))
        importer.embed_passages(session, FakeEmbedder())
        session.commit()
        yield session
    app.dependency_overrides.clear()


def ask(client, question):
    response = client.post("/knowledge/search", json={"question": question})
    assert response.status_code == 200, response.text
    return response.json()


def entries(db, action):
    return db.scalars(select(AuditEntry).where(AuditEntry.action == action)).all()


def test_signed_out_callers_are_refused(db):
    client = TestClient(app, base_url="https://testserver")

    assert client.post("/knowledge/search", json={"question": CAUSES}).status_code == 401
    assert client.get("/knowledge/documents").status_code == 401


def test_a_question_with_evidence_gets_cited_passages(db):
    client, user_id = signed_in(db, "operator")

    answer = ask(client, CAUSES)

    assert (answer["method"], answer["model"], answer["threshold"]) == (
        "embedding",
        "fake-embed",
        0.3,
    )
    assert answer["insufficient_evidence"] is False
    assert answer["notice"] is None
    first = answer["passages"][0]
    assert (first["document_id"], first["section"]) == (
        "DOC-03",
        "Possible causes of high oil temperature",
    )
    assert first["title"] == "High oil temperature"
    assert first["label"].startswith("Demonstration document")
    assert 1 <= len(answer["passages"]) <= 3
    assert all(p["score"] >= 0.3 for p in answer["passages"])
    (entry,) = entries(db, "document.search")
    assert (entry.actor_id, entry.outcome, entry.resource_id) == (str(user_id), "allowed", None)


def test_a_question_without_evidence_gets_none(db, monkeypatch):
    # Hashed words collide in the fake's 64 dimensions, so a line no passage reaches is set.
    monkeypatch.setitem(service.THRESHOLDS, "fake-embed", 0.99)
    client, _ = signed_in(db, "operator")

    answer = ask(client, "zebra giraffe penguin")

    assert answer["insufficient_evidence"] is True
    assert answer["passages"] == []


def test_restricted_passages_are_for_engineers_only(db):
    operator, _ = signed_in(db, "operator")
    engineer, _ = signed_in(db, "engineer")

    assert all(p["document_id"] != "DOC-07" for p in ask(operator, YEARLY)["passages"])
    assert "DOC-07" in {p["document_id"] for p in ask(engineer, YEARLY)["passages"]}


@pytest.mark.parametrize("embedder", [DownEmbedder, lambda: FakeEmbedder("no-threshold")])
def test_without_usable_embeddings_keyword_search_answers_with_a_notice(db, embedder):
    app.dependency_overrides[api.get_embedder] = embedder
    client, _ = signed_in(db, "operator")

    answer = ask(client, CAUSES)

    assert (answer["method"], answer["model"], answer["threshold"]) == ("keyword", None, None)
    assert "shared words only" in answer["notice"]
    assert answer["passages"][0]["document_id"] == "DOC-03"


def test_search_needs_the_csrf_header(db):
    client, _ = signed_in(db, "operator")
    del client.headers["X-CSRF-Token"]

    assert client.post("/knowledge/search", json={"question": CAUSES}).status_code == 403
    assert entries(db, "document.search") == []


@pytest.mark.parametrize("question", ["", "ab", "x" * 501])
def test_questions_must_be_3_to_500_characters(db, question):
    client, _ = signed_in(db, "operator")

    assert client.post("/knowledge/search", json={"question": question}).status_code == 422


def test_document_list_is_filtered_by_role(db):
    operator, _ = signed_in(db, "operator")
    admin, _ = signed_in(db, "admin")

    seen = operator.get("/knowledge/documents").json()
    assert [d["id"] for d in seen] == [f"DOC-0{i}" for i in range(1, 7)]
    assert (seen[2]["title"], seen[2]["passages"], seen[2]["embedded"]) == (
        "High oil temperature",
        4,
        4,
    )
    assert len(admin.get("/knowledge/documents").json()) == 7


def test_a_document_shows_its_passages_in_order(db):
    engineer, _ = signed_in(db, "engineer")

    document = engineer.get("/knowledge/documents/DOC-07").json()

    assert (document["audience"], document["title"]) == ("engineer", "Routine maintenance")
    assert [p["position"] for p in document["passages"]] == [1, 2, 3, 4, 5]
    assert document["passages"][0]["section"] == "Before any work"


@pytest.mark.parametrize("document_id", ["DOC-07", "DOC-99"])
def test_restricted_and_unknown_documents_look_the_same_and_are_audited(db, document_id):
    operator, user_id = signed_in(db, "operator")

    response = operator.get(f"/knowledge/documents/{document_id}")

    assert (response.status_code, response.json()["detail"]) == (404, "Document not found.")
    (entry,) = entries(db, "document.view")
    assert (entry.actor_id, entry.outcome, entry.resource_id) == (
        str(user_id),
        "denied",
        document_id,
    )
