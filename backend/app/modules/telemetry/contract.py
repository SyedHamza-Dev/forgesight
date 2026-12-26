"""Telemetry event contract, schema version 1 (docs/architecture/event-contract.md)."""

from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictBool, field_validator

# Finite JSON numbers only: NaN, infinity and numbers sent as strings are rejected.
Reading = Annotated[float, Field(strict=True, allow_inf_nan=False)]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Readings(_Strict):
    tp2_bar: Reading
    tp3_bar: Reading
    h1_bar: Reading
    dv_pressure_bar: Reading
    reservoirs_bar: Reading
    motor_current_a: Reading
    oil_temperature_c: Reading


class Signals(_Strict):
    comp: StrictBool
    dv_electric: StrictBool
    towers: StrictBool
    mpg: StrictBool
    lps: StrictBool
    pressure_switch: StrictBool
    oil_level: StrictBool
    caudal_impulses: StrictBool


class TelemetryEvent(_Strict):
    schema_version: Literal[1]
    event_id: UUID
    machine_id: str = Field(min_length=1, max_length=50)
    source: str = Field(pattern=r"^replay:[a-z0-9-]{1,40}$")
    replay_run_id: UUID
    # A time zone is required, so no reading is placed at an ambiguous time.
    event_time: AwareDatetime
    readings: Readings
    signals: Signals

    @field_validator("event_time")
    @classmethod
    def _in_utc(cls, value: datetime) -> datetime:
        return value.astimezone(UTC)
