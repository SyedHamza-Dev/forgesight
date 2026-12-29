"""Find passages for a question. Only passages the caller's role may read are considered.

Two methods: keyword search (Postgres full text) and embedding search (local Ollama model)."""

from dataclasses import dataclass

from sqlalchemy import Text, cast, func, select
from sqlalchemy.dialects.postgresql import TSQUERY
from sqlalchemy.orm import Session

from app.modules.identity.permissions import ALLOWED_ROLES, READ_RESTRICTED_DOCUMENTS
from app.modules.knowledge.embeddings import Embedder, cosine
from app.modules.knowledge.models import Document, Passage

# all_words: a passage must contain every word of the question (after stemming and dropping
# stop words). any_word: one word is enough; more and rarer matches rank higher.
KEYWORD_MODES = ("all_words", "any_word")


@dataclass(frozen=True)
class Hit:
    passage_id: int
    document_id: str
    title: str
    label: str
    section: str
    text: str
    score: float


def readable_audiences(role: str) -> tuple[str, ...]:
    if role in ALLOWED_ROLES[READ_RESTRICTED_DOCUMENTS]:
        return ("all", "engineer")
    return ("all",)


def keyword_search(
    db: Session, question: str, *, role: str, limit: int = 5, mode: str = "any_word"
) -> list[Hit]:
    """Postgres full-text search, ranked by cover density (ts_rank_cd)."""
    if mode not in KEYWORD_MODES:
        raise ValueError(f"mode must be one of {KEYWORD_MODES}")
    query = func.plainto_tsquery("english", question)  # stems words, drops stop words, ANDs
    if mode == "any_word":
        query = cast(func.replace(cast(query, Text), "&", "|"), TSQUERY)
    score = func.ts_rank_cd(Passage.search_vector, query)
    rows = db.execute(
        select(
            Passage.id,
            Passage.document_id,
            Document.title,
            Document.label,
            Passage.section,
            Passage.text,
            score,
        )
        .join(Document, Document.id == Passage.document_id)
        .where(Document.audience.in_(readable_audiences(role)))
        .where(Passage.search_vector.bool_op("@@")(query))
        .order_by(score.desc(), Passage.id)
        .limit(limit)
    ).all()
    return [Hit(*row) for row in rows]


def embedding_search(
    db: Session, question: str, *, role: str, embedder: Embedder, limit: int = 5
) -> list[Hit]:
    """Cosine similarity between the question's vector and every readable passage's vector
    from the same model, computed in Python (ADR-0012). Raises EmbeddingUnavailable."""
    rows = db.execute(
        select(
            Passage.id,
            Passage.document_id,
            Document.title,
            Document.label,
            Passage.section,
            Passage.text,
            Passage.embedding,
        )
        .join(Document, Document.id == Passage.document_id)
        .where(Document.audience.in_(readable_audiences(role)))
        .where(Passage.embedding_model == embedder.model)
    ).all()
    if not rows:
        return []
    vector = embedder.query(question)
    hits = [Hit(*row[:6], score=cosine(vector, row.embedding)) for row in rows]
    hits.sort(key=lambda h: (-h.score, h.passage_id))
    return hits[:limit]
