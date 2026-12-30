"""Worker: moves events from the inbox into readings, scores completed windows, and writes
investigation explanations in a second thread.

Run with: uv run python -m app.worker
Ctrl+C finishes the current batch and the explanation in progress, then stops; a second Ctrl+C
stops at once (an interrupted explanation is taken again later).
"""

import argparse
import logging
import signal
import threading

from sqlalchemy import Engine
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.db import get_engine
from app.modules.detection import model
from app.modules.detection.model import Detectors
from app.modules.detection.pipeline import Run, all_runs, score_runs
from app.modules.investigations import jobs
from app.modules.investigations.llm import OllamaExplainer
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
    detectors: Detectors | None = None,
) -> None:
    """Process batches, then score completed windows, until `stop` is set. Without
    `detectors`, detection is off."""
    mode = detectors.mode if detectors else "off"
    pending: set[Run] | None = None  # runs that may have windows to score; None until loaded
    while not stop.is_set():
        scored = 0
        try:
            with Session(engine) as db:
                if detectors and pending is None:
                    pending = all_runs(db)
                outcome = process_batch(db, batch_size)
                db.commit()
                if detectors:
                    scored, pending = score_runs(db, detectors, pending | outcome.runs)
                    db.commit()
                # A separate transaction, so workers do not wait on each other's heartbeat.
                record_heartbeat(db, name, outcome.claimed, mode)
                db.commit()
        except OperationalError:
            logger.exception("Database unavailable; retrying in %s s", retry_seconds)
            stop.wait(retry_seconds)
            continue
        if scored:
            logger.info("Scored %s windows", scored)
        if outcome.claimed:
            logger.info(
                "Batch of %s: %s stored, %s duplicates, %s failed, %s set aside",
                outcome.claimed,
                outcome.stored,
                outcome.duplicates,
                outcome.failed,
                outcome.set_aside,
            )
        elif not scored:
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
    detectors = model.load()
    mode = detectors.mode if detectors else "off"
    engine = get_engine()
    explainer = OllamaExplainer()
    # A separate thread: one explanation takes a minute or more and must not hold up telemetry.
    explanations = threading.Thread(
        target=jobs.run, args=(engine, stop, explainer), name="explanations", daemon=True
    )
    explanations.start()
    logger.info(
        "Worker %s started, detection: %s, explanations: %s", args.name, mode, explainer.model
    )
    run(engine, stop, name=args.name, batch_size=args.batch_size, detectors=detectors)
    while explanations.is_alive():  # short joins, so that a second Ctrl+C still works
        explanations.join(0.5)
    logger.info("Worker %s stopped", args.name)


if __name__ == "__main__":
    main()
