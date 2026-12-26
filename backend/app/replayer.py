"""Replay the MetroPT-3 CSV into the ingest API as telemetry events.

Run from backend/ with the ingest key in the FORGESIGHT_INGEST_KEY environment variable:
    uv run python -m app.replayer --backfill     # as fast as the API accepts
    uv run python -m app.replayer --speed 60     # one dataset minute per real second
"""

import argparse
import csv
import json
import logging
import os
import time
import urllib.error
import urllib.request
import uuid
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.modules.telemetry.contract import TelemetryEvent
from app.modules.telemetry.ingest import MAX_EVENTS_PER_REQUEST

logger = logging.getLogger("app.replayer")

DEFAULT_CSV = Path(__file__).resolve().parents[2] / "data" / "raw" / "MetroPT3(AirCompressor).csv"
SOURCE = "replay:metropt3"
DATASET_START = datetime(2020, 2, 1, tzinfo=UTC)
# Data from April on stays unseen until M3 fixes the evaluation protocol
# (docs/data/dataset-exploration-plan.md), so the replayer does not read it.
EVALUATION_START = datetime(2020, 4, 1, tzinfo=UTC)
RETRY_DELAYS = (1, 2, 4, 8, 16)  # seconds between attempts

# CSV column to event field (docs/architecture/event-contract.md).
READINGS = {
    "TP2": "tp2_bar",
    "TP3": "tp3_bar",
    "H1": "h1_bar",
    "DV_pressure": "dv_pressure_bar",
    "Reservoirs": "reservoirs_bar",
    "Motor_current": "motor_current_a",
    "Oil_temperature": "oil_temperature_c",
}
SIGNALS = {
    "COMP": "comp",
    "DV_eletric": "dv_electric",
    "Towers": "towers",
    "MPG": "mpg",
    "LPS": "lps",
    "Pressure_switch": "pressure_switch",
    "Oil_level": "oil_level",
    "Caudal_impulses": "caudal_impulses",
}


class ReplayError(Exception):
    pass


def parse_time(value: str) -> datetime:
    """CSV timestamps carry no time zone; the contract treats them as UTC."""
    parsed = datetime.fromisoformat(value)
    return parsed.replace(tzinfo=UTC) if parsed.tzinfo is None else parsed.astimezone(UTC)


def _flag(value: str) -> bool:
    if value not in ("0.0", "1.0"):
        raise ValueError(f"expected 0.0 or 1.0, got {value!r}")
    return value == "1.0"


def read_events(
    path: Path, *, start: datetime, end: datetime, machine_id: str, run_id: uuid.UUID
) -> Iterator[TelemetryEvent]:
    """Yield one event per CSV row in [start, end), reading the file one row at a time."""
    with path.open(newline="", encoding="utf-8") as file:
        for line, row in enumerate(csv.DictReader(file), start=2):
            try:
                event_time = parse_time(row["timestamp"])
                if event_time < start:
                    continue
                if event_time >= end:
                    return  # timestamps only move forward (docs/data/exploration-report.md)
                event = TelemetryEvent(
                    schema_version=1,
                    event_id=uuid.uuid4(),
                    machine_id=machine_id,
                    source=SOURCE,
                    replay_run_id=run_id,
                    event_time=event_time,
                    readings={field: float(row[column]) for column, field in READINGS.items()},
                    signals={field: _flag(row[column]) for column, field in SIGNALS.items()},
                )
            except (KeyError, ValueError) as error:  # pydantic's ValidationError is a ValueError
                raise ReplayError(f"{path.name} line {line}: {error}") from error
            yield event


Send = Callable[[list[dict[str, Any]]], dict[str, Any]]


class HttpSender:
    """Posts one batch to the ingest API, retrying network errors and server errors.

    A retry sends the same body, so the same event IDs: the worker stores each event once.
    """

    def __init__(
        self,
        api_url: str,
        key: str,
        *,
        timeout: float = 30,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._url = api_url.rstrip("/") + "/ingest/events"
        self._key = key
        self._timeout = timeout
        self._sleep = sleep

    def __call__(self, events: list[dict[str, Any]]) -> dict[str, Any]:
        request = urllib.request.Request(
            self._url,
            data=json.dumps({"events": events}).encode(),
            method="POST",
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {self._key}"},
        )
        for attempt, delay in enumerate((*RETRY_DELAYS, None), start=1):
            try:
                with urllib.request.urlopen(request, timeout=self._timeout) as response:
                    return json.load(response)
            except urllib.error.HTTPError as error:
                if error.code < 500 and error.code != 429:
                    # Retrying will not help: wrong key, batch too large or invalid.
                    detail = error.read(300).decode(errors="replace")
                    raise ReplayError(
                        f"API refused the batch: HTTP {error.code} {detail}"
                    ) from error
                problem = f"HTTP {error.code}"
            except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
                problem = str(error)
            if delay is None:
                raise ReplayError(f"Giving up after {attempt} attempts: {problem}")
            logger.warning("Attempt %s failed (%s); retrying in %s s", attempt, problem, delay)
            self._sleep(delay)
        raise AssertionError("unreachable")


@dataclass
class Summary:
    accepted: int = 0
    rejected: int = 0
    batches: int = 0
    last_event_time: datetime | None = None


def replay(
    events: Iterable[TelemetryEvent],
    send: Send,
    *,
    speed: float | None,
    batch_size: int = MAX_EVENTS_PER_REQUEST,
    clock: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], None] = time.sleep,
) -> Summary:
    """Send events in batches. With a speed, keep dataset time `speed` times faster than real
    time; without one (backfill), send as fast as the API accepts."""
    summary = Summary()
    batch: list[TelemetryEvent] = []

    def flush() -> None:
        if not batch:
            return
        result = send([e.model_dump(mode="json") for e in batch])
        summary.accepted += result["accepted"]
        summary.rejected += result["rejected"]
        summary.batches += 1
        summary.last_event_time = batch[-1].event_time
        if result["rejected"]:
            logger.warning("%s events rejected: %s", result["rejected"], result["rejections"][:3])
        if summary.batches % 100 == 0:
            logger.info("%s events sent, up to %s", summary.accepted, summary.last_event_time)
        batch.clear()

    started = clock()
    first_time: datetime | None = None
    for event in events:
        if speed is not None:
            first_time = first_time or event.event_time
            due = (event.event_time - first_time).total_seconds() / speed
            if due > clock() - started:
                flush()
                # Sending took time, so measure again before waiting.
                wait = due - (clock() - started)
                if wait > 0:
                    sleep(wait)
        batch.append(event)
        if len(batch) >= batch_size:
            flush()
    flush()
    return summary


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--api-url", default="http://127.0.0.1:8000")
    parser.add_argument("--machine", default="compressor-001")
    parser.add_argument(
        "--from", dest="start", type=parse_time, default=DATASET_START, help="e.g. 2020-02-01"
    )
    parser.add_argument(
        "--to", dest="end", type=parse_time, default=EVALUATION_START, help="exclusive"
    )
    pace = parser.add_mutually_exclusive_group()
    pace.add_argument(
        "--speed", type=float, default=60.0, help="dataset seconds per real second (default 60)"
    )
    pace.add_argument("--backfill", action="store_true", help="send as fast as possible")
    args = parser.parse_args(argv)

    if args.end > EVALUATION_START:
        parser.error("--to is limited to 2020-04-01 until M3 fixes the evaluation protocol")
    if args.start >= args.end:
        parser.error("--from must be before --to")
    if args.speed <= 0:
        parser.error("--speed must be positive")
    key = os.environ.get("FORGESIGHT_INGEST_KEY")
    if not key:
        parser.error(
            "set FORGESIGHT_INGEST_KEY (create one with: python -m app.cli create-ingest-key)"
        )
    if not args.csv.is_file():
        parser.error(f"{args.csv} not found; run experiments/download_metropt3.py first")

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    run_id = uuid.uuid4()
    logger.info(
        "Replay run %s of %s, %s to %s, %s",
        run_id,
        args.machine,
        args.start,
        args.end,
        "backfill" if args.backfill else f"speed {args.speed:g}x",
    )
    events = read_events(
        args.csv, start=args.start, end=args.end, machine_id=args.machine, run_id=run_id
    )
    try:
        summary = replay(
            events, HttpSender(args.api_url, key), speed=None if args.backfill else args.speed
        )
    except ReplayError as error:
        logger.error("%s", error)
        raise SystemExit(1) from error
    except KeyboardInterrupt:
        logger.info("Stopped. Events already sent stay stored.")
        raise SystemExit(130) from None
    logger.info(
        "Done: %s events accepted, %s rejected, up to %s",
        summary.accepted,
        summary.rejected,
        summary.last_event_time,
    )


if __name__ == "__main__":
    main()
