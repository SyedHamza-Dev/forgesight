"""Read stored readings: the latest one, freshness, new arrivals and downsampled series.

One replay run of a machine is shown: the one that is receiving readings now, otherwise the one
that reaches furthest into the dataset (docs/plans/m8.md).
"""

import math
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.modules.telemetry.contract import Readings, Signals
from app.modules.telemetry.models import InboxEvent, Reading, WorkerHeartbeat

MEASUREMENTS = tuple(Readings.model_fields)
SIGNALS = tuple(Signals.model_fields)
# Data counts as stale when nothing new has arrived for this long. Freshness uses the time a
# reading reached ForgeSight, since replayed dataset times are from 2020.
STALE_AFTER = timedelta(minutes=2)
MIN_BUCKET = timedelta(seconds=10)  # the dataset's sampling interval
MAX_ARRIVALS = 400  # per request: an hour of readings, the most a page that follows them keeps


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
    signals: dict[str, float] | None  # share of the bucket's readings with the signal active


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
    """The reading that arrived most recently, whichever run it belongs to."""
    return db.scalars(
        select(Reading)
        .where(Reading.machine_id == machine_id)
        .order_by(Reading.ingested_at.desc())
        .limit(1)
    ).first()


def _run_ids(db: Session, machine_id: str) -> Iterator[UUID]:
    """The machine's replay runs. Each step jumps to the next run in the primary key's index, so
    the cost depends on the number of runs, not of readings."""
    query = select(Reading.replay_run_id).where(Reading.machine_id == machine_id)
    query = query.order_by(Reading.replay_run_id).limit(1)
    run_id = db.scalar(query)
    while run_id is not None:
        yield run_id
        run_id = db.scalar(query.where(Reading.replay_run_id > run_id))


def _newest_of_run(db: Session, machine_id: str, run_id: UUID) -> Reading | None:
    return db.scalars(
        select(Reading)
        .where(Reading.machine_id == machine_id, Reading.replay_run_id == run_id)
        .order_by(Reading.event_time.desc())
        .limit(1)
    ).first()


def latest_reading(db: Session, machine_id: str) -> Reading | None:
    """The reading with the newest dataset time in the run to show.

    A run that is receiving readings comes first. When none is, the run that reaches furthest is
    shown, so that a short demonstration does not hide a replay of the whole dataset.
    """
    newest = last_received(db, machine_id)
    if newest is None:
        return None
    if not is_stale(newest.ingested_at):
        return _newest_of_run(db, machine_id, newest.replay_run_id)
    ends = (_newest_of_run(db, machine_id, run_id) for run_id in _run_ids(db, machine_id))
    return max(filter(None, ends), key=lambda reading: (reading.event_time, reading.ingested_at))


def arrivals(db: Session, machine_id: str, after: datetime) -> list[Reading]:
    """Readings of the run to show that are newer than `after` in dataset time, oldest first.
    At most the newest MAX_ARRIVALS."""
    latest = latest_reading(db, machine_id)
    if latest is None:
        return []
    found = db.scalars(
        select(Reading)
        .where(
            Reading.machine_id == machine_id,
            Reading.replay_run_id == latest.replay_run_id,
            Reading.event_time > after,
        )
        .order_by(Reading.event_time.desc())
        .limit(MAX_ARRIVALS)
    ).all()
    return list(reversed(found))


def series(
    db: Session,
    machine_id: str,
    *,
    start: datetime | None,
    end: datetime | None,
    max_buckets: int,
    default_span: timedelta,
    run_id: UUID | None = None,
) -> Series | None:
    """Min, max and average per time bucket over [start, end], and how much of the bucket each
    signal was active. From the given replay run, otherwise from the run to show.

    Without a range, the last `default_span` of the run is used. None when there is no data.
    """
    if run_id is None:
        latest = latest_reading(db, machine_id)
    else:
        latest = _newest_of_run(db, machine_id, run_id)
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
    columns += [func.avg(case((getattr(Reading, name), 1.0), else_=0.0)) for name in SIGNALS]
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
            buckets.append(Bucket(time=time, count=0, readings=None, signals=None))
        else:
            values = [float(v) for v in row[2:]]
            buckets.append(
                Bucket(
                    time=time,
                    count=row.count,
                    readings={
                        name: Stats(*values[i * 3 : i * 3 + 3])
                        for i, name in enumerate(MEASUREMENTS)
                    },
                    signals=dict(zip(SIGNALS, values[len(MEASUREMENTS) * 3 :], strict=True)),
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
