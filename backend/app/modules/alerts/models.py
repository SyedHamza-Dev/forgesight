from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    Double,
    ForeignKey,
    Identity,
    Index,
    String,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Alert(Base):
    """An alert raised by one detector (docs/ml/evaluation-protocol.md, section 6). Times are
    dataset times. An alert is a reason to look, never a confirmed fault."""

    __tablename__ = "alerts"
    __table_args__ = (
        CheckConstraint(
            "detector IN ('rule_baseline', 'isolation_forest')", name="alerts_detector_check"
        ),
        CheckConstraint(
            "outcome IN ('fault_found', 'no_fault_found', 'inconclusive')",
            name="alerts_outcome_check",
        ),
        CheckConstraint(
            "(resolved_at IS NULL) = (resolved_by IS NULL)"
            " AND (resolved_at IS NULL) = (outcome IS NULL)"
            " AND (resolved_at IS NULL) = (resolution_note IS NULL)",
            name="alerts_resolution_check",
        ),
        # Detection updates an open alert by this key, so rescoring never duplicates it.
        UniqueConstraint(
            "machine_id",
            "replay_run_id",
            "model_version",
            "detector",
            "started_at",
            name="alerts_window_key",
        ),
        Index("alerts_machine_raised_idx", "machine_id", "raised_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    machine_id: Mapped[str] = mapped_column(ForeignKey("machines.id"))
    replay_run_id: Mapped[UUID] = mapped_column(Uuid)
    model_version: Mapped[str] = mapped_column(String(50))
    detector: Mapped[str] = mapped_column(String(30))
    threshold: Mapped[float] = mapped_column(Double)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    raised_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    ended_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # None while open. Otherwise the end of the window that cleared it: the sixth calm window,
    # or the first window after a gap of 30 minutes or more.
    cleared_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    peak_score: Mapped[float] = mapped_column(Double)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Review by people (step 3.5); these times are wall-clock times.
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    acknowledged_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    outcome: Mapped[str | None] = mapped_column(String(20))
    resolution_note: Mapped[str | None] = mapped_column(String(2000))

    @property
    def status(self) -> str:
        if self.resolved_at:
            return "resolved"
        return "acknowledged" if self.acknowledged_at else "new"
