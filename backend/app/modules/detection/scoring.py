"""Rule baseline score and alert rules (docs/ml/evaluation-protocol.md, sections 5 and 6).

Standard library only, shared with the offline experiments like features.py.
"""

from collections.abc import Iterable, Mapping
from dataclasses import asdict, dataclass, replace
from datetime import datetime, timedelta
from typing import Any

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


class AlertTracker:
    """The alert rules applied one observed window at a time, for live scoring.

    The state can be saved with `state()` and restored, so scoring can stop and resume.
    """

    def __init__(self, threshold: float, state: Mapping[str, Any] | None = None) -> None:
        self.threshold = threshold
        state = state or {}
        self._index: int = state.get("index", 0)  # position of the next window in the sequence
        previous = state.get("previous")
        self._previous = datetime.fromisoformat(previous) if previous else None
        # high windows waiting for a raise: (index, start, score)
        self._run = [(i, datetime.fromisoformat(t), s) for i, t, s in state.get("run", [])]
        self._calm: int = state.get("calm", 0)  # consecutive low windows while an alert is open
        found = state.get("open")
        self.open: Alert | None = (
            Alert(**_parse_times(found, ("start", "raised_at", "end"))) if found else None
        )

    def add(self, start: datetime, score: float) -> list[Alert]:
        """Score the next observed window. Return the alert it clears, if any."""
        cleared: list[Alert] = []
        i = self._index
        self._index += 1
        previous = self._previous
        self._previous = start
        if previous is not None and start - previous - WINDOW >= CLEAR_GAP:
            cleared += self._close()
        if previous is None or start - previous != WINDOW:
            self._run, self._calm = [], 0
        if score >= self.threshold:
            self._calm = 0
            if self.open is not None:
                self.open = replace(
                    self.open, end=start + WINDOW, last=i, peak=max(self.open.peak, score)
                )
                return cleared
            self._run.append((i, start, score))
            if len(self._run) == RAISE_AFTER:
                self.open = Alert(
                    start=self._run[0][1],
                    raised_at=start + WINDOW,
                    end=start + WINDOW,
                    first=self._run[0][0],
                    last=i,
                    peak=max(s for _, _, s in self._run),
                )
                self._run = []
        else:
            self._run = []
            if self.open is not None:
                self._calm += 1
                if self._calm == CLEAR_AFTER:
                    cleared += self._close()
        return cleared

    def finish(self) -> list[Alert]:
        """Close the open alert at the end of a finished sequence."""
        return self._close()

    def _close(self) -> list[Alert]:
        closed = [self.open] if self.open is not None else []
        self.open, self._calm = None, 0
        return closed

    def state(self) -> dict[str, Any]:
        """JSON-safe state for the constructor."""
        return {
            "index": self._index,
            "previous": self._previous.isoformat() if self._previous else None,
            "run": [[i, t.isoformat(), s] for i, t, s in self._run],
            "calm": self._calm,
            "open": (
                {
                    **asdict(self.open),
                    **{k: getattr(self.open, k).isoformat() for k in ("start", "raised_at", "end")},
                }
                if self.open
                else None
            ),
        }


def _parse_times(values: Mapping[str, Any], keys: tuple[str, ...]) -> dict[str, Any]:
    return {**values, **{k: datetime.fromisoformat(values[k]) for k in keys}}


def find_alerts(scored: Iterable[tuple[datetime, float]], threshold: float) -> list[Alert]:
    """Turn (window start, score) pairs of observed windows, in time order, into alerts."""
    tracker = AlertTracker(threshold)
    alerts: list[Alert] = []
    for start, score in scored:
        alerts += tracker.add(start, score)
    return alerts + tracker.finish()
