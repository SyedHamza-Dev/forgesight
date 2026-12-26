import logging
import threading
import time
from datetime import UTC, datetime

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from app.modules.identity import service_credentials
from app.modules.identity.models import ServiceCredential
from app.modules.telemetry.contract import TelemetryEvent
from app.modules.telemetry.models import InboxEvent, Reading, RejectedEvent, WorkerHeartbeat
from app.modules.telemetry.processing import MAX_ATTEMPTS, MAX_BATCH_SIZE, process_batch
from app.modules.telemetry.publisher import InboxPublisher
from app.worker import run
from tests.events import make_event

pytestmark = [pytest.mark.integration, pytest.mark.usefixtures("clean_tables")]


@pytest.fixture
def app_engine(engines):
    return engines[1]


@pytest.fixture
def db(app_engine):
    with Session(app_engine) as session:
        yield session


@pytest.fixture
def credential_id(db):
    service_credentials.create(db, name="replayer", scope="ingest")
    db.commit()
    return db.scalars(select(ServiceCredential.id)).one()


def queue(db, credential_id, *events: dict) -> None:
    """Queue events the way the ingest API does."""
    validated = [TelemetryEvent.model_validate(e) for e in events]
    InboxPublisher(db).publish(validated, credential_id=credential_id)
    db.commit()


def queue_unchecked(db, credential_id, payload: dict) -> None:
    """Queue a payload the API would not accept, like one written under an older contract."""
    db.add(InboxEvent(credential_id=credential_id, payload=payload))
    db.commit()


def count(db, model) -> int:
    return db.scalar(select(func.count()).select_from(model))


def process(db, **kwargs):
    outcome = process_batch(db, **kwargs)
    db.commit()
    return outcome


def test_events_become_readings_and_leave_the_inbox(db, credential_id):
    queue(
        db,
        credential_id,
        make_event(0),
        make_event(10, readings__motor_current_a=5.91, signals__dv_electric=True),
        make_event(20),
    )

    outcome = process(db)

    assert (outcome.claimed, outcome.stored, outcome.duplicates) == (3, 3, 0)
    assert count(db, InboxEvent) == 0
    reading = db.scalars(select(Reading).order_by(Reading.event_time).offset(1).limit(1)).one()
    assert reading.event_time == datetime(2020, 2, 1, 0, 0, 10, tzinfo=UTC)
    assert reading.machine_id == "compressor-001"
    assert reading.source == "replay:metropt3"
    assert (reading.motor_current_a, reading.dv_electric) == (5.91, True)
    assert (reading.oil_temperature_c, reading.lps) == (53.6, False)


def test_redelivered_event_is_stored_once(db, credential_id):
    event = make_event(0)
    queue(db, credential_id, event, event)

    first = process(db)
    queue(db, credential_id, event)
    second = process(db)

    assert (first.stored, first.duplicates) == (1, 1)
    assert (second.stored, second.duplicates) == (0, 1)
    assert count(db, Reading) == 1
    assert count(db, InboxEvent) == 0


def test_bad_event_is_retried_then_set_aside_while_the_rest_are_stored(db, credential_id):
    queue(db, credential_id, make_event(0))
    queue_unchecked(db, credential_id, make_event(10, machine_id="compressor-999"))
    queue_unchecked(db, credential_id, make_event(20, schema_version=2))
    queue(db, credential_id, make_event(30))

    first = process(db)

    assert (first.stored, first.failed, first.set_aside) == (2, 2, 0)
    waiting = db.scalars(select(InboxEvent).order_by(InboxEvent.id)).all()
    assert [w.attempts for w in waiting] == [1, 1]
    assert "foreign key" in waiting[0].last_error
    assert "schema_version" in waiting[1].last_error

    for _ in range(MAX_ATTEMPTS - 1):
        last = process(db)

    assert (last.stored, last.failed, last.set_aside) == (0, 0, 2)
    assert count(db, InboxEvent) == 0
    assert count(db, Reading) == 2
    reasons = db.scalars(select(RejectedEvent.reason).order_by(RejectedEvent.id)).all()
    assert reasons[0].startswith("worker: ") and "foreign key" in reasons[0]
    assert reasons[1].startswith("worker: schema_version")
    assert db.scalars(select(RejectedEvent.credential_id)).all() == [credential_id] * 2


def test_two_workers_never_take_the_same_events(app_engine, db, credential_id):
    queue(db, credential_id, *(make_event(i * 10) for i in range(10)))

    with Session(app_engine) as first, Session(app_engine) as second:
        # Both transactions stay open, so the first still holds its rows.
        a = process_batch(first, limit=5)
        b = process_batch(second, limit=5)
        first.commit()
        second.commit()

    assert (a.claimed, b.claimed) == (5, 5)
    assert (a.stored + b.stored, a.duplicates + b.duplicates) == (10, 0)
    assert count(db, Reading) == 10
    assert count(db, InboxEvent) == 0


def test_largest_allowed_batch_fits_in_one_query_and_larger_is_refused(db, credential_id):
    queue(
        db,
        credential_id,
        *(
            make_event(event_time=f"2020-02-01T{i // 3600:02d}:{i // 60 % 60:02d}:{i % 60:02d}Z")
            for i in range(MAX_BATCH_SIZE)
        ),
    )

    assert process(db, limit=MAX_BATCH_SIZE).stored == MAX_BATCH_SIZE
    with pytest.raises(ValueError):
        process_batch(db, limit=MAX_BATCH_SIZE + 1)


def test_crash_before_commit_loses_nothing(app_engine, db, credential_id):
    queue(db, credential_id, make_event(0), make_event(10))

    with Session(app_engine) as crashing:
        assert process_batch(crashing).stored == 2
        # Closed without commit, as when the process dies mid-batch.

    assert count(db, InboxEvent) == 2
    assert count(db, Reading) == 0
    assert process(db).stored == 2


def wait_for(condition, seconds: float = 5.0) -> bool:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if condition():
            return True
        time.sleep(0.05)
    return False


def test_worker_loop_processes_records_heartbeat_and_stops(app_engine, db, credential_id):
    queue(db, credential_id, make_event(0), make_event(10), make_event(20))
    stop = threading.Event()
    worker = threading.Thread(
        target=run, args=(app_engine, stop), kwargs={"name": "test", "idle_seconds": 0.05}
    )
    worker.start()
    try:
        assert wait_for(lambda: count(db, Reading) == 3)
    finally:
        stop.set()
        worker.join(5)

    assert not worker.is_alive()
    assert count(db, InboxEvent) == 0
    heartbeat = db.scalars(select(WorkerHeartbeat)).one()
    assert (heartbeat.name, heartbeat.total_processed) == ("test", 3)


def test_worker_loop_waits_out_a_database_outage(caplog):
    # Nothing listens on port 1, so every connection attempt fails (about 2 s each on Windows).
    unreachable = create_engine(
        "postgresql+psycopg://nobody:none@127.0.0.1:1/none", connect_args={"connect_timeout": 1}
    )
    stop = threading.Event()
    worker = threading.Thread(target=run, args=(unreachable, stop), kwargs={"retry_seconds": 0.05})
    with caplog.at_level(logging.ERROR, logger="app.worker"):
        worker.start()
        try:
            # A second failure shows the loop kept going after the first.
            assert wait_for(lambda: len(caplog.records) >= 2, seconds=15)
        finally:
            stop.set()
            worker.join(5)

    assert not worker.is_alive()
    assert "Database unavailable" in caplog.records[0].getMessage()
    unreachable.dispose()
