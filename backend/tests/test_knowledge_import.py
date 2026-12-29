import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import cli
from app.modules.audit.models import AuditEntry
from app.modules.knowledge import importer
from app.modules.knowledge.importer import DocumentError, parse, parse_folder
from app.modules.knowledge.models import Document, Passage
from tests.knowledge_fakes import DownEmbedder, FakeEmbedder

LABEL = "Demonstration document written for ForgeSight. Not from any manufacturer."


def markdown(
    *,
    id="DOC-91",
    audience="all",
    label=LABEL,
    body="# Title\n\nIntro, not stored.\n\n## First\nOne.\nTwo.\n\n## Second\nThree.\n",
):
    return (
        f"---\nid: {id}\ntitle: A test document\nversion: 2\naudience: {audience}\n"
        f"label: {label}\n---\n\n{body}"
    ).encode()


def test_sections_become_passages_and_text_before_the_first_is_dropped():
    document = parse("test.md", markdown())

    assert (document.id, document.version, document.audience) == ("DOC-91", 2, "all")
    assert document.label == LABEL
    assert [(s.heading, s.text) for s in document.sections] == [
        ("First", "One.\nTwo."),
        ("Second", "Three."),
    ]
    assert len(document.sha256) == 64


def test_windows_line_endings_are_accepted():
    assert len(parse("test.md", markdown().replace(b"\n", b"\r\n")).sections) == 2


@pytest.mark.parametrize(
    ("name", "content", "message"),
    [
        ("test.txt", markdown(), "only .md"),
        ("test.md", b"x" * (importer.MAX_BYTES + 1), "larger than"),
        ("test.md", b"\xff\xfe", "not UTF-8"),
        ("test.md", b"# No front matter\n## A\nText\n", "front matter block"),
        ("test.md", markdown(id="12"), "DOC-01"),
        ("test.md", markdown(audience="operator"), "audience"),
        ("test.md", markdown(label="Official manual"), "Demonstration document"),
        ("test.md", markdown().replace(b"version: 2", b"version: two"), "whole number"),
        ("test.md", markdown().replace(b"title: A test document\n", b""), "missing title"),
        ("test.md", markdown(body="# Only a title\nNo sections.\n"), "no '## ' sections"),
        ("test.md", markdown(body="## Empty\n\n## Next\nText\n"), "'Empty' is empty"),
        ("test.md", markdown(body="## Same\nA\n## Same\nB\n"), "same heading"),
        ("test.md", markdown(body="## \nText\n"), "heading is empty"),
        ("test.md", markdown(body="## Long\n" + "x" * 5001 + "\n"), "over 5,000"),
    ],
)
def test_invalid_files_are_refused_with_the_file_name(name, content, message):
    with pytest.raises(DocumentError, match=message) as refused:
        parse(name, content)

    assert str(refused.value).startswith(f"{name}: ")


def test_the_demo_documents_parse():
    documents = parse_folder(importer.DEMO_DIR)

    assert [d.id for d in documents] == [f"DOC-0{i}" for i in range(1, 8)]
    assert all(d.label.startswith("Demonstration document") for d in documents)
    assert {d.id for d in documents if d.audience == "engineer"} == {"DOC-07"}
    assert sum(len(d.sections) for d in documents) == 30


def test_a_folder_with_a_duplicate_id_is_refused(tmp_path):
    (tmp_path / "a.md").write_bytes(markdown())
    (tmp_path / "b.md").write_bytes(markdown())

    with pytest.raises(DocumentError, match="DOC-91"):
        parse_folder(tmp_path)


def test_one_bad_file_stops_the_whole_folder(tmp_path):
    (tmp_path / "a.md").write_bytes(markdown())
    (tmp_path / "b.md").write_bytes(markdown(id="DOC-92", audience="nobody"))

    with pytest.raises(DocumentError, match="b.md"):
        parse_folder(tmp_path)


def stored(db):
    return db.execute(
        select(Passage.document_id, Passage.position, Passage.section, Passage.text).order_by(
            Passage.document_id, Passage.position
        )
    ).all()


def import_audits(db):
    return db.scalars(
        select(AuditEntry.resource_id).where(AuditEntry.action == "document.import")
    ).all()


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_import_stores_documents_and_passages_once(engines):
    _, app = engines
    documents = [parse("test.md", markdown())]
    with Session(app) as db:
        first = importer.import_documents(db, documents)
        db.commit()
        again = importer.import_documents(db, documents)
        db.commit()

        assert [(r.status, r.passages) for r in first] == [("imported", 2)]
        assert [r.status for r in again] == ["unchanged"]
        assert stored(db) == [
            ("DOC-91", 1, "First", "One.\nTwo."),
            ("DOC-91", 2, "Second", "Three."),
        ]
        assert db.get(Document, "DOC-91").audience == "all"
        assert import_audits(db) == ["DOC-91"]


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_a_changed_file_replaces_its_passages(engines):
    _, app = engines
    with Session(app) as db:
        importer.import_documents(db, [parse("test.md", markdown())])
        db.commit()
        changed = parse("test.md", markdown(audience="engineer", body="## Only\nNew text.\n"))
        result = importer.import_documents(db, [changed])
        db.commit()

        assert [r.status for r in result] == ["updated"]
        assert stored(db) == [("DOC-91", 1, "Only", "New text.")]
        assert db.get(Document, "DOC-91").audience == "engineer"
        assert import_audits(db) == ["DOC-91", "DOC-91"]


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_command_imports_and_embeds_the_demo_folder(engines, monkeypatch, capsys):
    _, app = engines
    monkeypatch.setattr(cli, "get_engine", lambda: app)
    monkeypatch.setattr(cli, "OllamaEmbedder", FakeEmbedder)

    assert cli.main(["import-documents"]) == 0

    out = capsys.readouterr().out
    assert "DOC-07: imported, 5 passages" in out
    assert "Embedded 30 passages with fake-embed." in out
    with Session(app) as db:
        assert db.scalar(select(func.count()).select_from(Document)) == 7
        assert db.scalar(select(func.count()).select_from(Passage)) == 30
        assert set(db.scalars(select(Passage.embedding_model))) == {"fake-embed"}


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_command_still_imports_when_ollama_is_down(engines, monkeypatch, capsys):
    _, app = engines
    monkeypatch.setattr(cli, "get_engine", lambda: app)
    monkeypatch.setattr(cli, "OllamaEmbedder", DownEmbedder)

    assert cli.main(["import-documents"]) == 0

    assert "keywords only" in capsys.readouterr().err
    with Session(app) as db:
        assert db.scalar(select(func.count()).select_from(Passage)) == 30
        assert set(db.scalars(select(Passage.embedding_model))) == {None}


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_command_imports_nothing_when_a_file_is_bad(engines, monkeypatch, capsys, tmp_path):
    _, app = engines
    monkeypatch.setattr(cli, "get_engine", lambda: app)
    (tmp_path / "a.md").write_bytes(markdown())
    (tmp_path / "b.md").write_bytes(b"not a document")

    assert cli.main(["import-documents", str(tmp_path)]) == 1

    assert "Nothing imported" in capsys.readouterr().err
    with Session(app) as db:
        assert db.scalar(select(func.count()).select_from(Document)) == 0
