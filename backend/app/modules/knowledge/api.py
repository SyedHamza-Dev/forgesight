"""Demonstration documents and search, for any signed-in user (filtered by role)."""

from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Request
from pydantic import BaseModel, Field

from app.modules.identity.api import CurrentPrincipal, Database
from app.modules.knowledge import service
from app.modules.knowledge.embeddings import Embedder, OllamaEmbedder

router = APIRouter(prefix="/knowledge", tags=["knowledge"])

DocumentId = Annotated[str, Path(max_length=20)]


def get_embedder() -> Embedder:
    return OllamaEmbedder()


class Question(BaseModel):
    question: str = Field(min_length=3, max_length=500)


class PassageHit(BaseModel):
    document_id: str
    title: str
    label: str
    section: str
    text: str
    score: float


class SearchOut(BaseModel):
    method: Literal["embedding", "keyword"]
    model: str | None
    threshold: float | None  # passages below it are not returned (embedding search only)
    insufficient_evidence: bool
    notice: str | None
    passages: list[PassageHit]


class DocumentOut(BaseModel):
    id: str
    title: str
    version: int
    audience: Literal["all", "engineer"]
    label: str
    imported_at: datetime
    passages: int
    embedded: int  # passages with a vector from any model


class PassageOut(BaseModel):
    position: int
    section: str
    text: str


class DocumentDetail(BaseModel):
    id: str
    title: str
    version: int
    audience: Literal["all", "engineer"]
    label: str
    imported_at: datetime
    passages: list[PassageOut]


def _actor(principal: CurrentPrincipal, request: Request) -> service.Actor:
    return service.Actor(principal.user, request.state.request_id)


@router.post("/search")
def search(
    body: Question,
    principal: CurrentPrincipal,
    request: Request,
    db: Database,
    embedder: Annotated[Embedder, Depends(get_embedder)],
) -> SearchOut:
    """Up to three passages that answer the question, or insufficient evidence."""
    answer = service.search(db, _actor(principal, request), body.question.strip(), embedder)
    db.commit()
    return SearchOut(
        method=answer.method,
        model=answer.model,
        threshold=answer.threshold,
        insufficient_evidence=answer.insufficient_evidence,
        notice=answer.notice,
        passages=[
            PassageHit(
                document_id=h.document_id,
                title=h.title,
                label=h.label,
                section=h.section,
                text=h.text,
                score=h.score,
            )
            for h in answer.passages
        ],
    )


@router.get("/documents")
def list_documents(
    principal: CurrentPrincipal, request: Request, db: Database
) -> list[DocumentOut]:
    return [
        DocumentOut(
            id=s.document.id,
            title=s.document.title,
            version=s.document.version,
            audience=s.document.audience,
            label=s.document.label,
            imported_at=s.document.imported_at,
            passages=s.passages,
            embedded=s.embedded,
        )
        for s in service.list_documents(db, _actor(principal, request))
    ]


@router.get("/documents/{document_id}")
def get_document(
    document_id: DocumentId, principal: CurrentPrincipal, request: Request, db: Database
) -> DocumentDetail:
    try:
        document, passages = service.get_document(db, _actor(principal, request), document_id)
    except service.NotFound:
        raise HTTPException(404, "Document not found.") from None
    return DocumentDetail(
        id=document.id,
        title=document.title,
        version=document.version,
        audience=document.audience,
        label=document.label,
        imported_at=document.imported_at,
        passages=[
            PassageOut(position=p.position, section=p.section, text=p.text) for p in passages
        ],
    )
