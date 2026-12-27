from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Double,
    ForeignKey,
    Identity,
    Index,
    Integer,
    String,
    Text,
    Uuid,
    func,
)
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


class Reading(Base):
    """One stored sensor reading. The primary key makes a redelivered event a no-op."""

    __tablename__ = "readings"
    __table_args__ = (Index("readings_machine_ingested_idx", "machine_id", "ingested_at"),)

    machine_id: Mapped[str] = mapped_column(ForeignKey("machines.id"), primary_key=True)
    replay_run_id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    event_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)
    event_id: Mapped[UUID] = mapped_column(Uuid)
    source: Mapped[str] = mapped_column(String(50))
    ingested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    tp2_bar: Mapped[float] = mapped_column(Double)
    tp3_bar: Mapped[float] = mapped_column(Double)
    h1_bar: Mapped[float] = mapped_column(Double)
    dv_pressure_bar: Mapped[float] = mapped_column(Double)
    reservoirs_bar: Mapped[float] = mapped_column(Double)
    motor_current_a: Mapped[float] = mapped_column(Double)
    oil_temperature_c: Mapped[float] = mapped_column(Double)
    comp: Mapped[bool] = mapped_column(Boolean)
    dv_electric: Mapped[bool] = mapped_column(Boolean)
    towers: Mapped[bool] = mapped_column(Boolean)
    mpg: Mapped[bool] = mapped_column(Boolean)
    lps: Mapped[bool] = mapped_column(Boolean)
    pressure_switch: Mapped[bool] = mapped_column(Boolean)
    oil_level: Mapped[bool] = mapped_column(Boolean)
    caudal_impulses: Mapped[bool] = mapped_column(Boolean)


class WorkerHeartbeat(Base):
    """When each worker last ran, for /health (step 2.5)."""

    __tablename__ = "worker_heartbeats"

    name: Mapped[str] = mapped_column(String(50), primary_key=True)
    last_run_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_batch: Mapped[int] = mapped_column(Integer)
    total_processed: Mapped[int] = mapped_column(BigInteger)
    detail: Mapped[str | None] = mapped_column(String(50))  # the detection mode
