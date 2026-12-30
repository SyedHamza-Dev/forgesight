from datetime import datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    String,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class Ticket(Base):
    """Work a person asked for after an investigation; at most one per investigation. The
    application role may change only the status and the priority."""

    __tablename__ = "tickets"
    __table_args__ = (
        CheckConstraint("priority IN ('low', 'medium', 'high')", name="tickets_priority_check"),
        CheckConstraint(
            "status IN ('open', 'in_progress', 'done', 'cancelled')", name="tickets_status_check"
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    investigation_id: Mapped[int] = mapped_column(ForeignKey("investigations.id"), unique=True)
    machine_id: Mapped[str] = mapped_column(String(50), ForeignKey("machines.id"))
    title: Mapped[str] = mapped_column(String(150))
    note: Mapped[str] = mapped_column(String(2000))
    priority: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TicketChange(Base):
    """One changed field of a ticket. Rows are only ever added."""

    __tablename__ = "ticket_changes"
    __table_args__ = (Index("ticket_changes_ticket_idx", "ticket_id"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    ticket_id: Mapped[int] = mapped_column(ForeignKey("tickets.id"))
    field: Mapped[str] = mapped_column(String(20))
    old: Mapped[str] = mapped_column(String(20))
    new: Mapped[str] = mapped_column(String(20))
    changed_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
