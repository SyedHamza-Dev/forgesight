"""Read stored readings: the latest one, freshness and downsampled series.

Only the most recently received replay run of a machine is shown (docs/plans/m2.md).
"""

import math
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.telemetry.contract import Readings, Signals
from app.modules.telemetry.models import InboxEvent, Reading, WorkerHeartbeat

MEASUREMENTS = tuple(Readings.model_fields)
SIGNALS = tuple(Signals.model_fields)
# Data counts as stale when nothing new has arrived for this long. Freshness uses the time a
# reading reached ForgeSight, since replayed dataset times are from 2020.
STALE_AFTER = timedelta(minutes=2)
MIN_BUCKET = timedelta(seconds=10)  # the dataset's sampling interval


@dataclass
class Stats:
    min: float
    max: float
    avg: float


@dataclass
class Bucket:
    time: datetime
    count: int
    # None for a bucket with no readings, so charts show a gap instead of joining the line.
    readings: dict[str, Stats] | None


@dataclass
class Series:
    machine_id: str
    replay_run_id: UUID
    start: datetime
    end: datetime
    bucket_seconds: int
    buckets: list[Bucket]


def is_stale(received_at: datetime, now: datetime | None = None) -> bool:
    return (now or datetime.now(UTC)) - received_at > STALE_AFTER


def last_received(db: Session, machine_id: str) -> Reading | None:
    """The reading that arrived most recently, which also names the latest run."""
    return db.scalars(
        select(Reading)
        .where(Reading.machine_id == machine_id)
        .order_by(Reading.ingested_at.desc())
        .limit(1)
    ).first()


def latest_reading(db: Session, machine_id: str) -> Reading | None:
    """The reading with the newest dataset time in the latest run."""
    newest = last_received(db, machine_id)
    if newest is None:
        return None
    return db.scalars(
        select(Reading)
        .where(Reading.machine_id == machine_id, Reading.replay_run_id == newest.replay_run_id)
        .order_by(Reading.event_time.desc())
        .limit(1)
    ).one()


def series(
    db: Session,
    machine_id: str,
    *,
    start: datetime | None,
    end: datetime | None,
    max_buckets: int,
    default_span: timedelta,
) -> Series | None:
    """Min, max and average per time bucket over [start, end] of the latest run.

    Without a range, the last `default_span` of the run is used. None when there is no data.
    """
    latest = latest_reading(db, machine_id)
    if latest is None:
        return None
    end = end or latest.event_time
    start = start or end - default_span
    width = max(
        MIN_BUCKET, timedelta(seconds=math.ceil((end - start).total_seconds() / max_buckets))
    )

    bucket = func.date_bin(width, Reading.event_time, start).label("bucket")
    columns = [bucket, func.count().label("count")]
    for name in MEASUREMENTS:
        column = getattr(Reading, name)
        columns += [func.min(column), func.max(column), func.avg(column)]
    rows = db.execute(
        select(*columns)
        .where(
            Reading.machine_id == machine_id,
            Reading.replay_run_id == latest.replay_run_id,
            Reading.event_time >= start,
            Reading.event_time <= end,
        )
        .group_by(bucket)
        .order_by(bucket)
    ).all()

    found = {row[0]: row for row in rows}
    buckets = []
    time = start
    while time <= end:
        row = found.get(time)
        if row is None:
            buckets.append(Bucket(time=time, count=0, readings=None))
        else:
            values = row[2:]
            buckets.append(
                Bucket(
                    time=time,
                    count=row.count,
                    readings={
                        name: Stats(*(float(v) for v in values[i * 3 : i * 3 + 3]))
                        for i, name in enumerate(MEASUREMENTS)
                    },
                )
            )
        time += width
    return Series(
        machine_id=machine_id,
        replay_run_id=latest.replay_run_id,
        start=start,
        end=end,
        bucket_seconds=int(width.total_seconds()),
        buckets=buckets,
    )


@dataclass
class PipelineState:
    inbox_pending: int
    worker_last_run_at: datetime | None
    detection: str | None = None  # mode of the worker that ran last


def pipeline_state(db: Session) -> PipelineState:
    last = db.execute(
        select(WorkerHeartbeat.last_run_at, WorkerHeartbeat.detail)
        .order_by(WorkerHeartbeat.last_run_at.desc())
        .limit(1)
    ).first()
    return PipelineState(
        inbox_pending=db.scalar(select(func.count()).select_from(InboxEvent)) or 0,
        worker_last_run_at=last.last_run_at if last else None,
        detection=last.detail if last else None,
    )
