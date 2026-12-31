"""Replay the afternoon of a real air leak for someone who watches the app (M8).

    docker compose exec api python -m app.cli demo

The readings take the same way as in any other replay: ingest API, inbox, worker, detectors. They
are the dataset's own rows of 15 July 2020, 12:20 to 20:00, with the fourth air leak the operator
reported (backend/demo/, cut out by experiments/export_demo_excerpt.py). MetroPT-3, CC BY 4.0.
Historical data, not live equipment.
"""

import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from app.replayer import Send, read_events, replay

EXCERPT = Path(__file__).resolve().parents[1] / "demo" / "leak-2020-07-15.csv"
MACHINE = "compressor-001"


@dataclass(frozen=True)
class Part:
    start: datetime
    speed: float | None  # dataset seconds per real second; None: all at once
    text: str


def _at(hour: int, minute: int) -> datetime:
    return datetime(2020, 7, 15, hour, minute, tzinfo=UTC)


# About three and a half minutes. The long middle of the leak, where little changes, runs faster.
# The detectors look back one hour. With the hour before sent first, they judge the leak exactly
# as in a replay of the whole dataset, and the alerts are the evaluated ones.
PARTS = (
    Part(_at(12, 20), None, "The hour before, all at once."),
    Part(_at(13, 20), 60, "The compressor fills the air tank, stops, and fills it again."),
    Part(_at(14, 25), 60, "The leak: the compressor no longer stops. An alert follows."),
    Part(_at(14, 50), 300, "Four hours, faster. It keeps pumping, and still the tank empties."),
    Part(_at(18, 45), 60, "The leak is over: the compressor rests again and the alerts clear."),
)
END = _at(20, 0)


def play(
    send: Send,
    *,
    run_id: uuid.UUID | None = None,
    say: Callable[[str], None] = print,
    replay: Callable[..., object] = replay,
) -> None:
    """Send the afternoon as one replay run, telling its story as it goes."""
    run_id = run_id or uuid.uuid4()
    ends = [part.start for part in PARTS[1:]] + [END]
    for part, end in zip(PARTS, ends, strict=True):
        say(f"{part.start:%H:%M}  {part.text}")
        events = read_events(EXCERPT, start=part.start, end=end, machine_id=MACHINE, run_id=run_id)
        replay(events, send, speed=part.speed)
