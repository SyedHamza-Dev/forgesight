"""Telemetry worker: moves events from the inbox into readings.

Run with: uv run python -m app.worker
Ctrl+C finishes the current batch and stops; a second Ctrl+C stops at once.
"""

import argparse
import logging
import signal
import threading

from sqlalchemy import Engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.db import get_engine
from app.modules.telemetry.processing import (
    BATCH_SIZE,
    MAX_BATCH_SIZE,
    process_batch,
    record_heartbeat,
)

logger = logging.getLogger("app.worker")


def run(
    engine: Engine,
    stop: threading.Event,
    *,
    name: str = "telemetry",
    batch_size: int = BATCH_SIZE,
    idle_seconds: float = 1.0,
    retry_seconds: float = 5.0,
) -> None:
    """Process batches until `stop` is set."""
    while not stop.is_set():
        try:
            with Session(engine) as db:
                outcome = process_batch(db, batch_size)
                db.commit()
                # A separate transaction, so workers do not wait on each other's heartbeat.
                record_heartbeat(db, name, outcome.claimed)
                db.commit()
        except OperationalError:
            logger.exception("Database unavailable; retrying in %s s", retry_seconds)
            stop.wait(retry_seconds)
            continue
        if outcome.claimed:
            logger.info(
                "Batch of %s: %s stored, %s duplicates, %s failed, %s set aside",
                outcome.claimed,
                outcome.stored,
                outcome.duplicates,
                outcome.failed,
                outcome.set_aside,
            )
        else:
            stop.wait(idle_seconds)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--name", default="telemetry", help="name shown in the heartbeat")
    parser.add_argument("--batch-size", type=int, default=BATCH_SIZE)
    args = parser.parse_args()
    if not 1 <= args.batch_size <= MAX_BATCH_SIZE:
        parser.error(f"--batch-size must be between 1 and {MAX_BATCH_SIZE}")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    stop = threading.Event()

    def request_stop(signum: int, _frame: object) -> None:
        logger.info("Stopping after the current batch")
        stop.set()
        signal.signal(signum, signal.SIG_DFL)

    signal.signal(signal.SIGINT, request_stop)
    signal.signal(signal.SIGTERM, request_stop)
    logger.info("Worker %s started", args.name)
    run(get_engine(), stop, name=args.name, batch_size=args.batch_size)
    logger.info("Worker %s stopped", args.name)


if __name__ == "__main__":
    main()
