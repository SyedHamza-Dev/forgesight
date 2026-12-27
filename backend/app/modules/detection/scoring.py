"""Rule baseline score and alert rules (docs/ml/evaluation-protocol.md, sections 5 and 6).

Standard library only, shared with the offline experiments like features.py.
"""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta

from app.modules.detection.features import WINDOW

RAISE_AFTER = 3  # consecutive observed windows at or above the threshold
CLEAR_AFTER = 6  # consecutive observed windows below it
CLEAR_GAP = timedelta(minutes=30)  # missing data this long also clears an alert


@dataclass(frozen=True)
class Limits:
    """Normal operating envelope of one feature, learned from training data."""

    low: float
    high: float
    span: float  # scale for distances outside the envelope; always > 0


def impute(features: Mapping[str, float | None], medians: Mapping[str, float]) -> dict[str, float]:
    """Replace missing feature values with their training medians."""
    return {name: medians[name] if value is None else value for name, value in features.items()}


def envelope_score(features: Mapping[str, float], limits: Mapping[str, Limits]) -> float:
    """Rule baseline: distance of the most extreme feature outside its envelope, in envelope
    spans. 0 when every feature is inside."""
    worst = 0.0
    for name, lim in limits.items():
        value = features[name]
        worst = max(worst, (lim.low - value) / lim.span, (value - lim.high) / lim.span)
    return worst


@dataclass(frozen=True)
class Alert:
    start: datetime  # start of the first window at or above the threshold
    raised_at: datetime  # end of the window that completed the raise condition
    end: datetime  # end of the last window at or above the threshold
    first: int  # index of the first and last such window in the scored sequence
    last: int
    peak: float  # highest window score


def find_alerts(scored: Iterable[tuple[datetime, float]], threshold: float) -> list[Alert]:
    """Turn (window start, score) pairs of observed windows, in time order, into alerts."""
    alerts: list[Alert] = []
    run: list[tuple[int, datetime, float]] = []  # high windows waiting for a raise
    open_alert: dict | None = None
    calm = 0  # consecutive low windows while an alert is open
    previous: datetime | None = None

    def close() -> None:
        nonlocal open_alert
        if open_alert is not None:
            alerts.append(Alert(**open_alert))
            open_alert = None

    for i, (start, score) in enumerate(scored):
        adjacent = previous is not None and start - previous == WINDOW
        if previous is not None and start - previous - WINDOW >= CLEAR_GAP:
            close()
        if not adjacent:
            run, calm = [], 0
        previous = start
        if score >= threshold:
            calm = 0
            if open_alert is not None:
                open_alert["end"] = start + WINDOW
                open_alert["last"] = i
                open_alert["peak"] = max(open_alert["peak"], score)
                continue
            run.append((i, start, score))
            if len(run) == RAISE_AFTER:
                open_alert = {
                    "start": run[0][1],
                    "raised_at": start + WINDOW,
                    "end": start + WINDOW,
                    "first": run[0][0],
                    "last": i,
                    "peak": max(s for _, _, s in run),
                }
                run = []
        else:
            run = []
            if open_alert is not None:
                calm += 1
                if calm == CLEAR_AFTER:
                    close()
                    calm = 0
    close()
    return alerts
