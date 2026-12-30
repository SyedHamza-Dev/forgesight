from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Investigation(Base):
    """The evidence code collected for one alert (docs/plans/m5.md). The package is written once
    and never changed: the application role may not update this table."""

    __tablename__ = "investigations"
    __table_args__ = (Index("investigations_alert_idx", "alert_id"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    alert_id: Mapped[int] = mapped_column(ForeignKey("alerts.id"))
    machine_id: Mapped[str] = mapped_column(String(50), ForeignKey("machines.id"))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    package: Mapped[dict[str, Any]] = mapped_column(JSONB)


class Explanation(Base):
    """The language model's explanation of an investigation, written by a worker job. Also the
    job itself: pending, running, then done or failed."""

    __tablename__ = "explanations"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'running', 'done', 'failed')", name="explanations_status_check"
        ),
        Index("explanations_status_idx", "status", "created_at"),
    )

    investigation_id: Mapped[int] = mapped_column(ForeignKey("investigations.id"), primary_key=True)
    status: Mapped[str] = mapped_column(String(20))
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    model: Mapped[str | None] = mapped_column(String(100))
    prompt_version: Mapped[str | None] = mapped_column(String(20))
    # The items that passed every check, by section; set when done.
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    # The items code dropped, with the reason; kept for evaluation, never shown.
    dropped: Mapped[list[dict[str, Any]] | None] = mapped_column(JSONB)
    failure: Mapped[str | None] = mapped_column(String(200))
