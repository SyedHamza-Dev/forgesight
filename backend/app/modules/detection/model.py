"""Load the frozen detector configuration (backend/models/detectors-v1/).

The files are written by experiments/train_detectors.py and never changed by the backend.
"""

import hashlib
import json
import logging
from collections.abc import Mapping
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from app.modules.detection.features import CONTEXT, FEATURES, MIN_ROWS, WINDOW
from app.modules.detection.forest import Forest
from app.modules.detection.scoring import (
    CLEAR_AFTER,
    CLEAR_GAP,
    RAISE_AFTER,
    Limits,
    envelope_score,
    impute,
)

logger = logging.getLogger(__name__)

MODEL_DIR = Path(__file__).resolve().parents[3] / "models" / "detectors-v1"

RULE_BASELINE = "rule_baseline"
ISOLATION_FOREST = "isolation_forest"


class ModelError(Exception):
    """The configuration does not match this code."""


@dataclass(frozen=True)
class February:
    """Reference values from the training month, for showing a reading next to what is normal."""

    load_share_median: float  # median share of an hour under load
    load_share_high: float  # upper limit of an hour's share under load
    oil_max_high_c: float  # upper limit of a window's highest oil temperature
    reservoirs_min_low_bar: float  # lower limit of a window's lowest reservoir pressure


@dataclass(frozen=True)
class Detectors:
    version: str
    medians: Mapping[str, float]
    limits: Mapping[str, Limits]
    thresholds: Mapping[str, float]  # per detector name
    forest: Forest | None  # None when its file is missing or does not match its SHA-256

    @property
    def mode(self) -> str:
        return "rules_and_isolation_forest" if self.forest else "rules_only"

    @property
    def february(self) -> February:
        return February(
            load_share_median=self.medians["load_fraction_1h"],
            load_share_high=self.limits["load_fraction_1h"].high,
            oil_max_high_c=self.limits["oil_temperature_max"].high,
            reservoirs_min_low_bar=self.limits["reservoirs_min"].low,
        )

    def score(self, features: Mapping[str, float | None]) -> dict[str, float]:
        """Scores of one observed window, per detector."""
        x = impute(features, self.medians)
        scores = {RULE_BASELINE: envelope_score(x, self.limits)}
        if self.forest:
            scores[ISOLATION_FOREST] = self.forest.score([x[name] for name in FEATURES])
        return scores


@lru_cache
def current() -> Detectors | None:
    """The detectors from MODEL_DIR, loaded once per process."""
    return load()


def load(directory: Path = MODEL_DIR) -> Detectors | None:
    """The detectors, or None (logged) when the metadata is unusable."""
    try:
        meta = json.loads((directory / "metadata.json").read_text())
        _check(meta)
        limits = {n: Limits(**v) for n, v in meta["rule_baseline"]["limits"].items()}
        thresholds = {RULE_BASELINE: float(meta["rule_baseline"]["threshold"])}
        medians = {name: float(meta["medians"][name]) for name in FEATURES}
    except (OSError, ValueError, KeyError, TypeError, ModelError) as error:
        logger.error("Detection is off: unusable model metadata in %s: %s", directory, error)
        return None

    forest = None
    info = meta.get("isolation_forest", {})
    try:
        content = (directory / info["file"]).read_bytes()
        if hashlib.sha256(content).hexdigest() != info["sha256"]:
            raise ModelError("SHA-256 does not match metadata.json")
        forest = Forest(json.loads(content))
        thresholds[ISOLATION_FOREST] = float(info["threshold"])
    except (OSError, ValueError, KeyError, TypeError, ModelError) as error:
        logger.warning("Isolation Forest is off, rule baseline only: %s", error)
    return Detectors(meta["version"], medians, limits, thresholds, forest)


def _check(meta: Mapping) -> None:
    """Refuse a configuration trained with other features or rules than this code uses."""
    expected = {
        "features": list(FEATURES),
        "limits": sorted(FEATURES),
        "window": {
            "minutes": WINDOW.total_seconds() / 60,
            "min_rows": MIN_ROWS,
            "context_minutes": CONTEXT.total_seconds() / 60,
        },
        "alert_rules": {
            "raise_after_windows": RAISE_AFTER,
            "clear_after_windows": CLEAR_AFTER,
            "clear_gap_minutes": CLEAR_GAP.total_seconds() / 60,
        },
    }
    found = {
        "features": meta["features"],
        "limits": sorted(meta["rule_baseline"]["limits"]),
        "window": meta["window"],
        "alert_rules": meta["alert_rules"],
    }
    for key, value in expected.items():
        if found[key] != value:
            raise ModelError(f"{key} differ from the code")
