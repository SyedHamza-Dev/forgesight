"""Shared helpers for the M3 detection experiments (docs/ml/evaluation-protocol.md).

Window features and alert rules come from the backend's detection module, which uses only the
standard library, so training, evaluation and live scoring share one implementation.
"""

import csv
import hashlib
import subprocess
import sys
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))  # ponytail: the backend is not an installable package

from app.modules.detection.features import (  # noqa: E402
    CONTEXT,
    FEATURES,
    MIN_ROWS,
    WINDOW,
    Row,
    window_features,
    windows,
)
from app.modules.detection.forest import Forest  # noqa: E402
from app.modules.detection.scoring import (  # noqa: E402
    CLEAR_AFTER,
    CLEAR_GAP,
    RAISE_AFTER,
    Limits,
    envelope_score,
    find_alerts,
    impute,
)

CSV = ROOT / "data" / "raw" / "MetroPT3(AirCompressor).csv"
MODEL_DIR = ROOT / "backend" / "models" / "detectors-v1"

TRAIN = (datetime(2020, 2, 1), datetime(2020, 3, 1))
VALIDATION = (datetime(2020, 3, 1), datetime(2020, 4, 1))
TEST = (datetime(2020, 4, 1), datetime(2020, 9, 1))

# CSV column to Row field (docs/architecture/event-contract.md; same as backend/app/replayer.py).
ANALOG = {
    "TP2": "tp2_bar",
    "TP3": "tp3_bar",
    "H1": "h1_bar",
    "DV_pressure": "dv_pressure_bar",
    "Reservoirs": "reservoirs_bar",
    "Motor_current": "motor_current_a",
    "Oil_temperature": "oil_temperature_c",
}
DIGITAL = {
    "COMP": "comp",
    "DV_eletric": "dv_electric",
    "Towers": "towers",
    "MPG": "mpg",
    "LPS": "lps",
    "Pressure_switch": "pressure_switch",
    "Oil_level": "oil_level",
    "Caudal_impulses": "caudal_impulses",
}


def read_rows(start: datetime, end: datetime) -> Iterator[Row]:
    """Rows with start <= time < end. Stops reading at the first row at or after end, so later
    months are never parsed."""
    with CSV.open(newline="") as f:
        for record in csv.DictReader(f):
            t = datetime.fromisoformat(record["timestamp"])
            if t >= end:
                return
            if t < start:
                continue
            values = {field: float(record[col]) for col, field in ANALOG.items()}
            values |= {field: record[col] == "1.0" for col, field in DIGITAL.items()}
            yield Row(event_time=t, **values)


def window_table(start: datetime, end: datetime) -> list[tuple[datetime, dict]]:
    """(window start, features) for every observed window in the period. Rows from the hour
    before start are read too, as context for the first windows."""
    table = []
    for window_start, rows, context in windows(read_rows(start - CONTEXT, end)):
        if window_start < start:
            continue
        features = window_features(rows, context)
        if features:
            table.append((window_start, features))
    return table


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def git_state() -> tuple[str, bool]:
    """(commit, has uncommitted changes)."""
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    dirty = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True))
    return commit, dirty


__all__ = [
    "CLEAR_AFTER",
    "CLEAR_GAP",
    "CONTEXT",
    "FEATURES",
    "MIN_ROWS",
    "RAISE_AFTER",
    "WINDOW",
    "Forest",
    "Limits",
    "envelope_score",
    "find_alerts",
    "impute",
]
