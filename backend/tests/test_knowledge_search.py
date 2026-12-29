import pytest
from sqlalchemy.orm import Session

from app.modules.knowledge import importer
from app.modules.knowledge.search import keyword_search, readable_audiences

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]


@pytest.fixture
def db(engines):
    _, app = engines
    with Session(app) as session:
        importer.import_documents(session, importer.parse_folder(importer.DEMO_DIR))
        session.commit()
        yield session


def test_restricted_documents_are_for_engineers_and_admins():
    assert readable_audiences("operator") == ("all",)
    assert readable_audiences("engineer") == ("all", "engineer")
    assert readable_audiences("admin") == ("all", "engineer")


def test_words_are_stemmed_and_the_best_passage_comes_first(db):
    hits = keyword_search(db, "causes of rising oil temperatures", role="operator")

    assert (hits[0].document_id, hits[0].section) == (
        "DOC-03",
        "Possible causes of high oil temperature",
    )
    assert hits[0].label.startswith("Demonstration document")
    assert [h.score for h in hits] == sorted((h.score for h in hits), reverse=True)


def test_an_operator_never_gets_a_restricted_passage(db):
    question = "which parts are replaced every year"

    engineer = keyword_search(db, question, role="engineer", limit=30)
    operator = keyword_search(db, question, role="operator", limit=30)

    assert ("DOC-07", "Every year") in {(h.document_id, h.section) for h in engineer}
    assert all(h.document_id != "DOC-07" for h in operator)


def test_all_words_needs_every_word_and_any_word_needs_one(db):
    assert keyword_search(db, "oil zebra", role="admin", mode="all_words") == []
    assert keyword_search(db, "oil zebra", role="admin", mode="any_word") != []


def test_a_question_of_only_stop_words_finds_nothing(db):
    for mode in ("all_words", "any_word"):
        assert keyword_search(db, "what is it and how", role="admin", mode=mode) == []


def test_limit_and_mode_are_checked(db):
    assert len(keyword_search(db, "pressure", role="admin", limit=2)) == 2
    with pytest.raises(ValueError, match="mode"):
        keyword_search(db, "pressure", role="admin", mode="fuzzy")
