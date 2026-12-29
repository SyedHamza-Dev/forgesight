"""Documents and search for people (M4 step 4.5).

Every function filters by the caller's role (docs/security/access-control.md). The caller
commits.
"""

from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.audit import service as audit
from app.modules.identity.models import User
from app.modules.knowledge.embeddings import Embedder, EmbeddingUnavailable
from app.modules.knowledge.models import Document, Passage
from app.modules.knowledge.search import Hit, embedding_search, keyword_search, readable_audiences

# Below this cosine similarity a passage is not evidence. Chosen on the dev split by the rule
# in scripts/evaluate_retrieval.py (choose_threshold); valid only for the model it was chosen
# for. A model without a threshold is not used, and search falls back to keywords.
THRESHOLDS: dict[str, float] = {"nomic-embed-text": 0.67}  # 2026-12-29, 16 of 17 dev correct
MAX_PASSAGES = 3
KEYWORD_NOTICE = (
    "Search by meaning is unavailable, so these passages were found by shared words only. "
    "They may not answer the question, and an answer that is not in the documents cannot be "
    "recognised this way."
)


class NotFound(Exception):
    """Unknown, or restricted for the caller's role: the two cannot be told apart."""


@dataclass(frozen=True)
class Actor:
    user: User
    request_id: str


@dataclass(frozen=True)
class Answer:
    method: str  # "embedding" or "keyword"
    model: str | None
    threshold: float | None
    insufficient_evidence: bool
    passages: list[Hit]
    notice: str | None  # shown with keyword results


@dataclass(frozen=True)
class DocumentSummary:
    document: Document
    passages: int
    embedded: int


def search(db: Session, actor: Actor, question: str, embedder: Embedder) -> Answer:
    """Passages that answer the question, or insufficient evidence. Audited without the
    question text."""
    audit.record(
        db,
        actor_type="user",
        actor_id=str(actor.user.id),
        action="document.search",
        outcome="allowed",
        resource_type="document",
        request_id=actor.request_id,
    )
    role = actor.user.role
    threshold = THRESHOLDS.get(embedder.model)
    if threshold is not None:
        try:
            hits = embedding_search(db, question, role=role, embedder=embedder, limit=MAX_PASSAGES)
        except EmbeddingUnavailable:
            hits = []
        if hits:
            kept = [h for h in hits if h.score >= threshold]
            return Answer("embedding", embedder.model, threshold, not kept, kept, None)
    hits = keyword_search(db, question, role=role, limit=MAX_PASSAGES, mode="any_word")
    return Answer("keyword", None, None, not hits, hits, KEYWORD_NOTICE)


def list_documents(db: Session, actor: Actor) -> list[DocumentSummary]:
    """The documents the caller may read, by id, with passage and embedding counts."""
    rows = db.execute(
        select(
            Document,
            func.count(Passage.id),
            func.count(Passage.embedding_model),
        )
        .outerjoin(Passage, Passage.document_id == Document.id)
        .where(Document.audience.in_(readable_audiences(actor.user.role)))
        .group_by(Document.id)
        .order_by(Document.id)
    ).all()
    return [DocumentSummary(d, passages, embedded) for d, passages, embedded in rows]


def get_document(db: Session, actor: Actor, document_id: str) -> tuple[Document, list[Passage]]:
    document = db.get(Document, document_id)
    if document is None or document.audience not in readable_audiences(actor.user.role):
        audit.record(
            db,
            actor_type="user",
            actor_id=str(actor.user.id),
            action="document.view",
            outcome="denied",
            resource_type="document",
            resource_id=document_id[:100],
            request_id=actor.request_id,
        )
        db.commit()  # so that the caller's rollback cannot lose it
        raise NotFound
    passages = db.scalars(
        select(Passage).where(Passage.document_id == document_id).order_by(Passage.position)
    ).all()
    return document, list(passages)
