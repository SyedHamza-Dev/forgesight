"""Window features for anomaly detection (docs/ml/evaluation-protocol.md, section 4).

Standard library only: the offline experiments import this module directly, so training and
live scoring compute features with the same code.
"""

from collections import deque
from collections.abc import Iterable, Iterator, Sequence
from datetime import datetime, timedelta
from typing import NamedTuple

WINDOW = timedelta(minutes=5)
CONTEXT = timedelta(minutes=60)  # trailing period for the cycle features, window included
MIN_ROWS = 15  # a window with fewer rows is unobserved
MAX_STEP = timedelta(seconds=60)  # longer steps are gaps, not continuous operation
OFF_CURRENT_A = 1.0  # below this the motor is off (exploration report, section 4)
MIN_IDLE = timedelta(minutes=5)  # idle time needed for a pressure-drop rate


class Row(NamedTuple):
    """One reading; field names match the readings table and the event contract."""

    event_time: datetime
    tp2_bar: float
    tp3_bar: float
    h1_bar: float
    dv_pressure_bar: float
    reservoirs_bar: float
    motor_current_a: float
    oil_temperature_c: float
    comp: bool
    dv_electric: bool
    towers: bool
    mpg: bool
    lps: bool
    pressure_switch: bool
    oil_level: bool
    caudal_impulses: bool


# Oil_level is left out: its meaning is unconfirmed (exploration report, section 4).
# Caudal_impulses is left out: it never changes in February, so neither detector can learn a
# normal range for it (docs/ml/validation-report.md).
FRACTION_SIGNALS = ("comp", "dv_electric", "towers", "mpg", "lps", "pressure_switch")
FEATURES = (
    "tp2_mean",
    "tp2_max",
    "tp3_mean",
    "h1_mean",
    "dv_pressure_max",
    "reservoirs_mean",
    "reservoirs_min",
    "motor_current_mean",
    "motor_current_max",
    "oil_temperature_mean",
    "oil_temperature_max",
    *(f"{name}_fraction" for name in FRACTION_SIGNALS),
    "load_fraction_1h",
    "load_starts_per_hour",
    "idle_pressure_slope",
)


def window_start(t: datetime) -> datetime:
    """Start of the clock-aligned 5-minute window holding t."""
    return t.replace(minute=t.minute - t.minute % 5, second=0, microsecond=0)


def windows(rows: Iterable[Row]) -> Iterator[tuple[datetime, list[Row], list[Row]]]:
    """Group time-ordered rows into windows. Yields (start, window rows, context rows) for every
    window that has rows; context rows are those in the hour before the window's end."""
    context: deque[Row] = deque()
    current: list[Row] = []
    start = None
    for row in rows:
        row_start = window_start(row.event_time)
        if start is not None and row_start != start:
            yield start, current, _trim(context, start + WINDOW)
            current = []
        start = row_start
        current.append(row)
        context.append(row)
    if start is not None:
        yield start, current, _trim(context, start + WINDOW)


def _trim(context: deque[Row], end: datetime) -> list[Row]:
    while context and context[0].event_time < end - CONTEXT:
        context.popleft()
    return [row for row in context if row.event_time < end]


def window_features(window: Sequence[Row], context: Sequence[Row]) -> dict[str, float | None]:
    """Features of one window, or an empty dict if the window is unobserved. Only
    idle_pressure_slope can be None (too little idle time in the context)."""
    if len(window) < MIN_ROWS:
        return {}
    n = len(window)

    def mean(name: str) -> float:
        return sum(getattr(r, name) for r in window) / n

    def top(name: str) -> float:
        return max(getattr(r, name) for r in window)

    features: dict[str, float | None] = {
        "tp2_mean": mean("tp2_bar"),
        "tp2_max": top("tp2_bar"),
        "tp3_mean": mean("tp3_bar"),
        "h1_mean": mean("h1_bar"),
        "dv_pressure_max": top("dv_pressure_bar"),
        "reservoirs_mean": mean("reservoirs_bar"),
        "reservoirs_min": min(r.reservoirs_bar for r in window),
        "motor_current_mean": mean("motor_current_a"),
        "motor_current_max": top("motor_current_a"),
        "oil_temperature_mean": mean("oil_temperature_c"),
        "oil_temperature_max": top("oil_temperature_c"),
    }
    for name in FRACTION_SIGNALS:
        features[f"{name}_fraction"] = mean(name)
    features.update(_cycle_features(context))
    return features


def _cycle_features(context: Sequence[Row]) -> dict[str, float | None]:
    """Compressor cycle features over the trailing hour. An air leak should make the reservoir
    lose pressure faster while the compressor is off, and so make it load more often."""
    load_starts = 0
    covered = timedelta(0)  # time spanned by continuous steps
    idle_time = timedelta(0)
    idle_drop = 0.0
    for before, after in zip(context, context[1:], strict=False):
        step = after.event_time - before.event_time
        if step > MAX_STEP:
            continue
        covered += step
        if after.dv_electric and not before.dv_electric:
            load_starts += 1
        idle = not before.dv_electric and not after.dv_electric
        if idle and max(before.motor_current_a, after.motor_current_a) < OFF_CURRENT_A:
            idle_time += step
            idle_drop += after.reservoirs_bar - before.reservoirs_bar
    hours = covered / timedelta(hours=1)
    return {
        "load_fraction_1h": sum(r.dv_electric for r in context) / len(context),
        "load_starts_per_hour": load_starts / hours if hours else 0.0,
        # bar per minute; negative while pressure falls
        "idle_pressure_slope": (
            idle_drop / (idle_time / timedelta(minutes=1)) if idle_time >= MIN_IDLE else None
        ),
    }
