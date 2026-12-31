import uuid

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import cli, demo
from app.modules.alerts.models import Alert
from app.modules.detection import model
from app.modules.detection.pipeline import score_runs
from app.modules.identity.models import ServiceCredential
from app.modules.identity.service_credentials import authenticate
from app.modules.telemetry.models import InboxEvent
from app.modules.telemetry.processing import process_batch
from app.replayer import ReplayError
from app.replayer import replay as real_replay


class FakeTime:
    """A clock that only moves when the replay waits."""

    def __init__(self):
        self.now = 0.0

    def replay(self, events, send, *, speed):
        return real_replay(
            events, send, speed=speed, clock=lambda: self.now, sleep=self.sleep, batch_size=100
        )

    def sleep(self, seconds):
        self.now += seconds


def play(send):
    time = FakeTime()
    said = []
    demo.play(send, run_id=uuid.UUID(int=1), say=said.append, replay=time.replay)
    return time.now, said


def test_demo_sends_the_whole_afternoon_as_one_run_in_a_few_minutes():
    sent = []

    def send(events):
        sent.extend(events)
        return {"accepted": len(events), "rejected": 0}

    seconds, said = play(send)

    assert len(sent) == 2772
    assert sent[0]["event_time"] == "2020-07-15T12:20:00Z"
    assert sent[-1]["event_time"] == "2020-07-15T19:59:58Z"
    assert {e["replay_run_id"] for e in sent} == {str(uuid.UUID(int=1))}
    times = [e["event_time"] for e in sent]
    assert times == sorted(times)
    assert 180 < seconds < 240
    assert [line[:5] for line in said] == ["12:20", "13:20", "14:25", "14:50", "18:45"]


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
def test_demo_raises_the_evaluated_alerts_of_the_leak(engines):
    with Session(engines[1]) as db:
        credential = ServiceCredential(name="demo", scope="ingest", key_hash="0" * 64)
        db.add(credential)
        db.flush()

        def send(events):
            db.add_all(InboxEvent(credential_id=credential.id, payload=e) for e in events)
            db.commit()
            return {"accepted": len(events), "rejected": 0}

        play(send)
        runs = set()
        while (outcome := process_batch(db, 1000)).claimed:
            runs |= outcome.runs
        while runs:
            _, runs = score_runs(db, model.load(), runs)

        alerts = db.scalars(select(Alert).order_by(Alert.started_at)).all()
    # The same times as in docs/ml/evaluation-results.json, from the whole dataset.
    assert [
        (a.detector, *(f"{t:%H:%M}" for t in (a.started_at, a.raised_at, a.ended_at, a.cleared_at)))
        for a in alerts
    ] == [
        ("rule_baseline", "14:15", "14:30", "19:10", "19:40"),
        ("isolation_forest", "16:10", "16:25", "19:20", "19:50"),
    ]


@pytest.mark.integration
@pytest.mark.usefixtures("clean_tables")
@pytest.mark.parametrize(
    ("error", "code"), [(None, 0), (ReplayError("no API"), 1), (KeyboardInterrupt(), 130)]
)
def test_demo_command_leaves_no_working_key_behind(engines, monkeypatch, capsys, error, code):
    monkeypatch.setattr(cli, "get_engine", lambda: engines[1])
    keys = []

    def fake_play(sender):
        keys.append(sender._key)
        with Session(engines[1]) as db:
            assert authenticate(db, keys[0], scope="ingest") is not None
        if error:
            raise error

    monkeypatch.setattr(demo, "play", fake_play)

    assert cli.main(["demo"]) == code

    with Session(engines[1]) as db:
        assert authenticate(db, keys[0], scope="ingest") is None
    printed = capsys.readouterr()
    assert keys[0] not in printed.out + printed.err
