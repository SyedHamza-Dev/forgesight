from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, DateTime, ForeignKey, Identity, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class InboxEvent(Base):
    """A validated event waiting for the worker. Delivery is at least once (ADR-0003)."""

    __tablename__ = "telemetry_inbox"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    credential_id: Mapped[int] = mapped_column(ForeignKey("service_credentials.id"))
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB)
    # Used by the worker to set aside an event that keeps failing.
    attempts: Mapped[int] = mapped_column(Integer, server_default="0")
    last_error: Mapped[str | None] = mapped_column(String(500))


class RejectedEvent(Base):
    """An event that failed validation, kept with the reason."""

    __tablename__ = "telemetry_rejected"

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    credential_id: Mapped[int | None] = mapped_column(ForeignKey("service_credentials.id"))
    # Text, not JSONB: a rejected event may hold values JSONB cannot store, such as NaN.
    payload: Mapped[str] = mapped_column(Text)
    reason: Mapped[str] = mapped_column(String(500))
