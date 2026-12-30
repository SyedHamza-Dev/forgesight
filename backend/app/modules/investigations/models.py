from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, DateTime, ForeignKey, Identity, Index, String, func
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
