import json

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.modules.knowledge import embeddings, importer
from app.modules.knowledge.embeddings import EmbeddingUnavailable, OllamaEmbedder, cosine
from app.modules.knowledge.models import Passage
from app.modules.knowledge.search import embedding_search
from tests.knowledge_fakes import FakeEmbedder


def test_cosine():
    assert cosine([1, 0], [2, 0]) == pytest.approx(1.0)
    assert cosine([1, 0], [0, 3]) == pytest.approx(0.0)
    assert cosine([1, 0], [-1, 0]) == pytest.approx(-1.0)
    assert cosine([0, 0], [1, 1]) == 0.0


class FakeResponse:
    def __init__(self, payload):
        self.payload = json.dumps(payload).encode()

    def read(self, *args):
        return self.payload

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def test_nomic_gets_its_task_prefixes(monkeypatch):
    sent = []

    def urlopen(request, timeout):
        sent.append(json.loads(request.data))
        return FakeResponse({"embeddings": [[0.1, 0.2]] * len(sent[-1]["input"])})

    monkeypatch.setattr(embeddings.urllib.request, "urlopen", urlopen)
    embedder = OllamaEmbedder("http://ollama.test", "nomic-embed-text")

    embedder.documents(["a passage"])
    embedder.query("a question")

    assert sent[0] == {"model": "nomic-embed-text", "input": ["search_document: a passage"]}
    assert sent[1]["input"] == ["search_query: a question"]


@pytest.mark.parametrize(
    "payload", [{"embeddings": []}, {"embeddings": [[float("nan")]]}, {"other": 1}]
)
def test_unusable_answers_are_refused(monkeypatch, payload):
    monkeypatch.setattr(
        embeddings.urllib.request, "urlopen", lambda request, timeout: FakeResponse(payload)
    )

    with pytest.raises(EmbeddingUnavailable):
        OllamaEmbedder("http://ollama.test", "all-minilm").query("x")


def test_an_unreachable_ollama_is_reported():
    with pytest.raises(EmbeddingUnavailable, match="all-minilm"):
        OllamaEmbedder("http://127.0.0.1:9", "all-minilm").query("x")


@pytest.fixture
def db(engines):
    _, app = engines
    with Session(app) as session:
        importer.import_documents(session, importer.parse_folder(importer.DEMO_DIR))
        session.commit()
        yield session


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_passages_are_embedded_once_per_model(db):
    fake = FakeEmbedder()

    assert importer.embed_passages(db, fake) == 30
    db.commit()
    assert importer.embed_passages(db, fake) == 0
    assert importer.embed_passages(db, FakeEmbedder("other-model")) == 30
    db.commit()

    assert set(db.scalars(select(Passage.embedding_model))) == {"other-model"}


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_a_changed_document_gets_new_vectors(db, tmp_path):
    fake = FakeEmbedder()
    importer.embed_passages(db, fake)
    db.commit()
    source = (importer.DEMO_DIR / "03-oil-temperature.md").read_text(encoding="utf-8")
    (tmp_path / "03.md").write_text(source.replace("58 °C", "59 °C"), encoding="utf-8")
    importer.import_documents(db, importer.parse_folder(tmp_path))
    db.commit()

    assert importer.embed_passages(db, fake) == 4


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_embedding_search_ranks_by_similarity_and_respects_roles(db):
    fake = FakeEmbedder()
    importer.embed_passages(db, fake)
    db.commit()

    hits = embedding_search(
        db, "possible causes of high oil temperature", role="operator", embedder=fake
    )
    assert (hits[0].document_id, hits[0].section) == (
        "DOC-03",
        "Possible causes of high oil temperature",
    )
    assert [h.score for h in hits] == sorted((h.score for h in hits), reverse=True)

    question = "every year replace oil filter"
    engineer = embedding_search(db, question, role="engineer", embedder=fake, limit=30)
    operator = embedding_search(db, question, role="operator", embedder=fake, limit=30)
    assert "DOC-07" in {h.document_id for h in engineer}
    assert all(h.document_id != "DOC-07" for h in operator)


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_embedding_search_uses_only_vectors_of_its_own_model(db):
    importer.embed_passages(db, FakeEmbedder("other-model"))
    db.commit()

    assert embedding_search(db, "oil", role="admin", embedder=FakeEmbedder()) == []
