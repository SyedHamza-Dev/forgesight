import json
import socket
import threading
import urllib.error
import uuid
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
import uvicorn
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import replayer
from app.db import get_db
from app.main import app
from app.modules.identity import service_credentials
from app.modules.telemetry.contract import TelemetryEvent
from app.modules.telemetry.models import Reading
from app.modules.telemetry.processing import process_batch
from app.replayer import (
    DATASET_END,
    DATASET_START,
    RETRY_DELAYS,
    HttpSender,
    ReplayError,
    read_events,
    replay,
)
from tests.events import make_event

HEADER = (
    ",timestamp,TP2,TP3,H1,DV_pressure,Reservoirs,Oil_temperature,Motor_current,COMP,"
    "DV_eletric,Towers,MPG,LPS,Pressure_switch,Oil_level,Caudal_impulses"
)
RUN = uuid.uuid4()


def csv_row(index: int, timestamp: str, comp: str = "1.0") -> str:
    return (
        f"{index},{timestamp},-0.0120000000000004,9.358,9.34,-0.0240000000000009,9.358,"
        f"53.60000000000001,0.04,{comp},0.0,1.0,1.0,0.0,1.0,1.0,1.0"
    )


def write_csv(tmp_path, *rows: str):
    path = tmp_path / "metropt3.csv"
    path.write_text("\n".join([HEADER, *rows]) + "\n", encoding="utf-8")
    return path


def read(path, start=DATASET_START, end=DATASET_END):
    return list(read_events(path, start=start, end=end, machine_id="compressor-001", run_id=RUN))


def make_events(count: int, step_seconds: int = 10) -> list[TelemetryEvent]:
    return [
        TelemetryEvent.model_validate(
            make_event(event_time=(DATASET_START + timedelta(seconds=i * step_seconds)).isoformat())
        )
        for i in range(count)
    ]


def test_csv_row_becomes_an_event(tmp_path):
    path = write_csv(
        tmp_path, csv_row(0, "2020-02-01 00:00:00"), csv_row(10, "2020-02-01 00:00:10", "0.0")
    )

    first, second = read(path)

    assert first.event_time == datetime(2020, 2, 1, tzinfo=UTC)
    assert (first.machine_id, first.source, first.replay_run_id) == (
        "compressor-001",
        "replay:metropt3",
        RUN,
    )
    assert first.readings.tp2_bar == -0.0120000000000004
    assert first.readings.oil_temperature_c == 53.60000000000001
    assert (first.signals.comp, first.signals.dv_electric) == (True, False)
    assert second.signals.comp is False
    assert second.replay_run_id == RUN
    assert first.event_id != second.event_id


def test_only_the_chosen_range_is_read_and_reading_stops_at_its_end(tmp_path):
    path = write_csv(
        tmp_path,
        csv_row(0, "2020-03-01 00:00:00"),
        csv_row(10, "2020-03-31 23:59:50"),
        csv_row(20, "2020-04-01 00:00:00"),
        # Would fail if read: proves nothing after the end is parsed.
        csv_row(30, "2020-04-01 00:00:10", comp="broken"),
    )

    events = read(
        path, start=datetime(2020, 3, 2, tzinfo=UTC), end=datetime(2020, 4, 1, tzinfo=UTC)
    )

    assert [e.event_time for e in events] == [datetime(2020, 3, 31, 23, 59, 50, tzinfo=UTC)]


def test_the_default_range_reads_to_the_last_row_of_the_dataset(tmp_path):
    path = write_csv(
        tmp_path, csv_row(0, "2020-04-01 00:00:00"), csv_row(10, "2020-09-01 03:59:50")
    )

    assert [e.event_time for e in read(path)] == [
        datetime(2020, 4, 1, tzinfo=UTC),
        datetime(2020, 9, 1, 3, 59, 50, tzinfo=UTC),
    ]


@pytest.mark.parametrize("bad", ["0.5", "", "nan"])
def test_bad_value_stops_the_replay_and_names_the_line(tmp_path, bad):
    path = write_csv(
        tmp_path, csv_row(0, "2020-02-01 00:00:00"), csv_row(10, "2020-02-01 00:00:10", bad)
    )

    with pytest.raises(ReplayError, match="line 3"):
        read(path)


def test_nan_reading_is_refused(tmp_path):
    row = csv_row(0, "2020-02-01 00:00:00").replace("9.34,", "nan,", 1)
    path = write_csv(tmp_path, row)

    with pytest.raises(ReplayError, match="h1_bar"):
        read(path)


class Recorder:
    def __init__(self, clock=None, send_seconds: float = 0):
        self.batches: list[list[dict]] = []
        self.clock = clock
        self.send_seconds = send_seconds

    def __call__(self, events):
        self.batches.append(events)
        if self.clock:
            self.clock.now += self.send_seconds
        return {"accepted": len(events), "rejected": 0, "rejections": []}


class FakeClock:
    def __init__(self):
        self.now = 0.0
        self.sleeps: list[float] = []

    def __call__(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds


def test_backfill_sends_full_batches_without_waiting():
    clock = FakeClock()
    send = Recorder()

    summary = replay(make_events(2500), send, speed=None, clock=clock, sleep=clock.sleep)

    assert [len(b) for b in send.batches] == [1000, 1000, 500]
    assert (summary.accepted, summary.batches) == (2500, 3)
    assert summary.last_event_time == DATASET_START + timedelta(seconds=24990)
    assert clock.sleeps == []


def test_speed_keeps_dataset_time_ahead_of_real_time_by_the_factor():
    clock = FakeClock()
    send = Recorder()

    # Events 10 dataset seconds apart at 10x: one per real second.
    replay(make_events(4), send, speed=10, clock=clock, sleep=clock.sleep)

    assert [len(b) for b in send.batches] == [1, 1, 1, 1]
    assert clock.sleeps == [1, 1, 1]


def test_speed_catches_up_in_batches_when_sending_is_slow():
    clock = FakeClock()
    send = Recorder(clock, send_seconds=5)

    replay(make_events(4), send, speed=10, clock=clock, sleep=clock.sleep)

    # The first send took 5 s, so the next three events were already due.
    assert [len(b) for b in send.batches] == [1, 3]
    assert clock.sleeps == []


class FakeApi:
    """A local HTTP server that answers with the given status codes in order."""

    def __init__(self, statuses: list[int]):
        self.statuses = statuses
        self.requests: list[tuple[str, dict]] = []
        api = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                api.requests.append((self.headers["Authorization"], body))
                status = api.statuses.pop(0)
                reply = {"accepted": len(body["events"]), "rejected": 0, "rejections": []}
                payload = json.dumps(reply if status == 202 else {"detail": "no"}).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()


@pytest.fixture
def fake_api():
    created = []

    def start(*statuses: int) -> FakeApi:
        created.append(FakeApi(list(statuses)))
        return created[-1]

    yield start
    for api in created:
        api.close()


def sender(api, sleeps: list):
    return HttpSender(api.url, "fs_ingest_test", sleep=sleeps.append)


def test_sender_posts_the_batch_with_the_key(fake_api):
    api = fake_api(202)
    sleeps = []

    result = sender(api, sleeps)([{"n": 1}, {"n": 2}])

    assert result["accepted"] == 2
    assert api.requests == [("Bearer fs_ingest_test", {"events": [{"n": 1}, {"n": 2}]})]
    assert sleeps == []


def test_sender_retries_server_errors_with_the_same_events(fake_api):
    api = fake_api(503, 500, 429, 202)
    sleeps = []
    events = [e.model_dump(mode="json") for e in make_events(2)]

    assert sender(api, sleeps)(events)["accepted"] == 2

    assert len(api.requests) == 4
    assert all(body == {"events": events} for _, body in api.requests)
    assert sleeps == list(RETRY_DELAYS[:3])


@pytest.mark.parametrize("status", [401, 413, 422])
def test_sender_does_not_retry_a_refused_batch(fake_api, status):
    api = fake_api(status)
    sleeps = []

    with pytest.raises(ReplayError, match=f"HTTP {status}"):
        sender(api, sleeps)([{"n": 1}])

    assert len(api.requests) == 1
    assert sleeps == []


def test_sender_gives_up_after_the_last_retry(fake_api):
    api = fake_api(*[503] * (len(RETRY_DELAYS) + 1))
    sleeps = []

    with pytest.raises(ReplayError, match="Giving up after 6 attempts"):
        sender(api, sleeps)([{"n": 1}])

    assert sleeps == list(RETRY_DELAYS)


def test_sender_retries_when_the_api_cannot_be_reached(monkeypatch):
    calls = []

    def unreachable(request, timeout):
        calls.append(request)
        raise urllib.error.URLError("connection refused")

    monkeypatch.setattr(replayer.urllib.request, "urlopen", unreachable)
    sleeps = []

    with pytest.raises(ReplayError, match="connection refused"):
        HttpSender("http://127.0.0.1:9", "key", sleep=sleeps.append)([{"n": 1}])

    assert len(calls) == len(RETRY_DELAYS) + 1


@pytest.mark.parametrize(
    ("args", "message"),
    [
        (["--from", "2020-03-01", "--to", "2020-02-01"], "--from must be before --to"),
        (["--speed", "0"], "--speed must be positive"),
        (["--speed", "5", "--backfill"], "not allowed with"),
    ],
)
def test_command_line_refuses_bad_options(monkeypatch, capsys, args, message):
    monkeypatch.setenv("FORGESIGHT_INGEST_KEY", "key")

    with pytest.raises(SystemExit) as stopped:
        replayer.main(args)

    assert stopped.value.code == 2
    assert message in capsys.readouterr().err


def test_command_line_requires_the_key(monkeypatch, capsys):
    monkeypatch.delenv("FORGESIGHT_INGEST_KEY", raising=False)

    with pytest.raises(SystemExit):
        replayer.main([])

    assert "FORGESIGHT_INGEST_KEY" in capsys.readouterr().err


@pytest.fixture
def live_api(engines):
    """The real API on a local port, using the test database."""
    _, app_engine = engines

    def test_db():
        with Session(app_engine) as session:
            yield session

    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning"))
    app.dependency_overrides[get_db] = test_db
    thread = threading.Thread(target=server.run)
    thread.start()
    try:
        deadline = datetime.now() + timedelta(seconds=10)
        while not server.started and datetime.now() < deadline:
            threading.Event().wait(0.05)
        assert server.started
        yield f"http://127.0.0.1:{port}"
    finally:
        server.should_exit = True
        thread.join(10)
        app.dependency_overrides.clear()


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_replay_through_the_real_api_and_worker_stores_each_reading_once(
    engines, live_api, tmp_path
):
    _, app_engine = engines
    with Session(app_engine) as db:
        key = service_credentials.create(db, name="replayer", scope="ingest")
        db.commit()
    path = write_csv(
        tmp_path, *(csv_row(i * 10, f"2020-02-01 00:00:{i * 10:02d}") for i in range(5))
    )
    events = read(path)

    first = replay(events, HttpSender(live_api, key), speed=None, batch_size=2)
    # Sending the same events again, as a retry after a lost response would.
    replay(events, HttpSender(live_api, key), speed=None)

    with Session(app_engine) as db:
        outcome = process_batch(db)
        db.commit()
        stored = db.scalar(select(func.count()).select_from(Reading))
    assert (first.accepted, first.batches) == (5, 3)
    assert (outcome.stored, outcome.duplicates) == (5, 5)
    assert stored == 5
