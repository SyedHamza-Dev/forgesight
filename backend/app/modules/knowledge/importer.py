"""Import maintenance documents from Markdown files into documents and passages.

A file starts with a front matter block of `key: value` lines between two `---` lines (id,
title, version, audience, label), then a `# Title` line. Each `## Heading` starts a passage
that runs to the next `## ` heading. Text before the first `## ` heading is not stored.
Files are untrusted input: they are validated, stored as plain text and never run or rendered
as HTML.
"""

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.modules.audit import service as audit
from app.modules.knowledge.embeddings import Embedder
from app.modules.knowledge.models import AUDIENCES, Document, Passage

DEMO_DIR = Path(__file__).resolve().parents[3] / "knowledge" / "demo"
MAX_BYTES = 100_000
MAX_SECTION_CHARS = 5_000
REQUIRED = ("id", "title", "version", "audience", "label")
ID_PATTERN = re.compile(r"DOC-\d{2}")
LABEL_START = "Demonstration document"


class DocumentError(ValueError):
    pass


@dataclass(frozen=True)
class Section:
    heading: str
    text: str


@dataclass(frozen=True)
class ParsedDocument:
    id: str
    title: str
    version: int
    audience: str
    label: str
    source_file: str
    sha256: str
    sections: tuple[Section, ...]


def parse(name: str, content: bytes) -> ParsedDocument:
    """Validate one file and split it into sections. Raises DocumentError naming the file."""
    try:
        return _parse(name, content)
    except DocumentError as error:
        raise DocumentError(f"{name}: {error}") from None


def _parse(name: str, content: bytes) -> ParsedDocument:
    if not name.endswith(".md"):
        raise DocumentError("only .md files are imported")
    if len(content) > MAX_BYTES:
        raise DocumentError(f"larger than {MAX_BYTES:,} bytes")
    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError:
        raise DocumentError("not UTF-8 text") from None
    lines = text.replace("\r\n", "\n").split("\n")

    if not lines or lines[0].strip() != "---" or "---" not in (s.strip() for s in lines[1:]):
        raise DocumentError("must start with a front matter block between two '---' lines")
    end = next(i for i in range(1, len(lines)) if lines[i].strip() == "---")
    meta: dict[str, str] = {}
    for line in lines[1:end]:
        key, sep, value = line.partition(":")
        if not sep:
            raise DocumentError(f"front matter line without ':': {line!r}")
        meta[key.strip()] = value.strip()
    missing = [key for key in REQUIRED if not meta.get(key)]
    if missing:
        raise DocumentError(f"front matter is missing {', '.join(missing)}")
    if not ID_PATTERN.fullmatch(meta["id"]):
        raise DocumentError("id must look like DOC-01")
    if not meta["version"].isdigit():
        raise DocumentError("version must be a whole number")
    if meta["audience"] not in AUDIENCES:
        raise DocumentError(f"audience must be one of: {', '.join(AUDIENCES)}")
    if not meta["label"].startswith(LABEL_START):
        raise DocumentError(f"label must start with {LABEL_START!r}")
    if len(meta["title"]) > 200 or len(meta["label"]) > 300:
        raise DocumentError("title or label too long")

    sections: list[Section] = []
    heading: str | None = None
    body: list[str] = []

    def close() -> None:
        if heading is None:
            return
        section = Section(heading, "\n".join(body).strip())
        if not section.text:
            raise DocumentError(f"section {heading!r} is empty")
        if len(section.text) > MAX_SECTION_CHARS:
            raise DocumentError(f"section {heading!r} is over {MAX_SECTION_CHARS:,} characters")
        sections.append(section)

    for line in lines[end + 1 :]:
        if line.startswith("## "):
            close()
            heading, body = line[3:].strip(), []
            if not heading or len(heading) > 200:
                raise DocumentError("a heading is empty or longer than 200 characters")
        elif heading is not None:
            body.append(line)
    close()
    if not sections:
        raise DocumentError("no '## ' sections")
    headings = [s.heading for s in sections]
    if len(set(headings)) != len(headings):
        raise DocumentError("two sections have the same heading")

    return ParsedDocument(
        id=meta["id"],
        title=meta["title"],
        version=int(meta["version"]),
        audience=meta["audience"],
        label=meta["label"],
        source_file=name,
        sha256=hashlib.sha256(content).hexdigest(),
        sections=tuple(sections),
    )


@dataclass(frozen=True)
class ImportResult:
    document_id: str
    status: str  # "imported", "updated" or "unchanged"
    passages: int


def parse_folder(folder: Path) -> list[ParsedDocument]:
    """Parse every .md file in the folder; any error stops the whole import."""
    files = sorted(p for p in folder.iterdir() if p.is_file())
    if not files:
        raise DocumentError(f"{folder} has no files")
    parsed = [parse(p.name, p.read_bytes()) for p in files]
    ids = [d.id for d in parsed]
    duplicates = sorted({i for i in ids if ids.count(i) > 1})
    if duplicates:
        raise DocumentError(f"the same id in more than one file: {', '.join(duplicates)}")
    return parsed


def import_documents(
    db: Session, documents: list[ParsedDocument], *, actor_type: str = "cli"
) -> list[ImportResult]:
    """Store new or changed documents and replace their passages. The caller commits.
    Documents not in the list are left as they are."""
    results = []
    for parsed in documents:
        document = db.get(Document, parsed.id)
        if document is not None and document.sha256 == parsed.sha256:
            results.append(ImportResult(parsed.id, "unchanged", len(parsed.sections)))
            continue
        status = "imported" if document is None else "updated"
        if document is None:
            document = Document(id=parsed.id)
            db.add(document)
        document.title, document.version = parsed.title, parsed.version
        document.audience, document.label = parsed.audience, parsed.label
        document.source_file, document.sha256 = parsed.source_file, parsed.sha256
        document.imported_at = func.now()
        db.flush()
        db.execute(delete(Passage).where(Passage.document_id == parsed.id))
        db.add_all(
            Passage(document_id=parsed.id, position=i, section=s.heading, text=s.text)
            for i, s in enumerate(parsed.sections, start=1)
        )
        audit.record(
            db,
            actor_type=actor_type,
            action="document.import",
            outcome="allowed",
            resource_type="document",
            resource_id=parsed.id,
        )
        results.append(ImportResult(parsed.id, status, len(parsed.sections)))
    return results


def embed_passages(db: Session, embedder: Embedder) -> int:
    """Add vectors from the embedder's model to passages without one from that model.
    Returns how many were embedded. Raises EmbeddingUnavailable; the caller commits."""
    passages = db.scalars(
        select(Passage)
        .where(Passage.embedding_model.is_distinct_from(embedder.model))
        .order_by(Passage.id)
    ).all()
    if not passages:
        return 0
    vectors = embedder.documents([embedding_text(p.section, p.text) for p in passages])
    for passage, vector in zip(passages, vectors, strict=True):
        passage.embedding, passage.embedding_model = vector, embedder.model
    return len(passages)


def embedding_text(section: str, text: str) -> str:
    """What is embedded for a passage: its heading and its text, as keyword search indexes."""
    return f"{section}\n{text}"
