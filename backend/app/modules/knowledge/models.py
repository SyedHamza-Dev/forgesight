from datetime import datetime

from sqlalchemy import (
    ARRAY,
    BigInteger,
    CheckConstraint,
    Computed,
    DateTime,
    Double,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import TSVECTOR
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

AUDIENCES = ("all", "engineer")


class Document(Base):
    """A maintenance document imported from a Markdown file (M4). Its text lives in passages."""

    __tablename__ = "documents"
    __table_args__ = (
        CheckConstraint("audience IN ('all', 'engineer')", name="documents_audience_check"),
    )

    id: Mapped[str] = mapped_column(String(20), primary_key=True)  # for example DOC-01
    title: Mapped[str] = mapped_column(String(200))
    version: Mapped[int] = mapped_column(Integer)
    # Who may read it: everyone signed in, or engineers and admins only.
    audience: Mapped[str] = mapped_column(String(20))
    label: Mapped[str] = mapped_column(String(300))  # shown with every passage
    source_file: Mapped[str] = mapped_column(String(200))
    sha256: Mapped[str] = mapped_column(String(64))  # of the file, to skip unchanged imports
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Passage(Base):
    """One section of a document: the unit that search returns and citations point to."""

    __tablename__ = "passages"
    __table_args__ = (
        UniqueConstraint("document_id", "position", name="passages_document_position_key"),
        Index("passages_search_idx", "search_vector", postgresql_using="gin"),
        CheckConstraint(
            "(embedding IS NULL) = (embedding_model IS NULL)", name="passages_embedding_check"
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"))
    position: Mapped[int] = mapped_column(Integer)  # 1 for the first section
    section: Mapped[str] = mapped_column(String(200))
    text: Mapped[str] = mapped_column(Text)
    # Kept by Postgres from section and text (English stemming) for keyword search.
    search_vector: Mapped[str] = mapped_column(
        TSVECTOR,
        Computed(
            "to_tsvector('english'::regconfig, (section::text || ' '::text) || text)",
            persisted=True,
        ),
    )
    # Set by the import when Ollama is reachable; None until then (keyword search only).
    embedding: Mapped[list[float] | None] = mapped_column(ARRAY(Double))
    embedding_model: Mapped[str | None] = mapped_column(String(100))
