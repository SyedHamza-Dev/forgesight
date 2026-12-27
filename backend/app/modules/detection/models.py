from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import DateTime, Double, ForeignKey, Integer, String, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class WindowScore(Base):
    """Features and detector scores of one observed 5-minute window."""

    __tablename__ = "window_scores"

    machine_id: Mapped[str] = mapped_column(ForeignKey("machines.id"), primary_key=True)
    replay_run_id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    model_version: Mapped[str] = mapped_column(String(50), primary_key=True)
    window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)
    row_count: Mapped[int] = mapped_column(Integer)
    # Before imputation: idle_pressure_slope can be null.
    features: Mapped[dict[str, Any]] = mapped_column(JSONB)
    rule_score: Mapped[float] = mapped_column(Double)
    forest_score: Mapped[float | None] = mapped_column(Double)  # None in rules-only mode


class DetectionCursor(Base):
    """How far one replay run has been scored, and the alert rules' state per detector."""

    __tablename__ = "detection_cursors"

    machine_id: Mapped[str] = mapped_column(ForeignKey("machines.id"), primary_key=True)
    replay_run_id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    model_version: Mapped[str] = mapped_column(String(50), primary_key=True)
    last_window_start: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    state: Mapped[dict[str, Any]] = mapped_column(JSONB)
