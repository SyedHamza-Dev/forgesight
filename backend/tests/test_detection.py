import json
import math
import random
import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from app.modules.detection import model
from app.modules.detection.features import (
    FEATURES,
    Row,
    window_features,
    window_start,
    windows,
)
from app.modules.detection.forest import Forest, average_path_length
from app.modules.detection.scoring import (
    AlertTracker,
    Limits,
    envelope_score,
    find_alerts,
    impute,
)

T0 = datetime(2020, 2, 1, tzinfo=UTC)
FIVE = timedelta(minutes=5)


def row(t: datetime, *, load: bool = False, current: float = 0.04, pressure: float = 9.0) -> Row:
    return Row(
        event_time=t,
        tp2_bar=8.9 if load else 0.0,
        tp3_bar=pressure,
        h1_bar=pressure,
        dv_pressure_bar=0.0,
        reservoirs_bar=pressure,
        motor_current_a=current,
        oil_temperature_c=60.0,
        comp=not load,
        dv_electric=load,
        towers=True,
        mpg=False,
        lps=False,
        pressure_switch=True,
        oil_level=True,
        caudal_impulses=True,
    )


def every_10s(start: datetime, count: int, **kwargs) -> list[Row]:
    return [row(start + timedelta(seconds=10 * i), **kwargs) for i in range(count)]


def test_window_start_aligns_to_five_minutes() -> None:
    assert window_start(T0 + timedelta(minutes=7, seconds=31)) == T0 + FIVE
    assert window_start(T0 + timedelta(minutes=10)) == T0 + 2 * FIVE


def test_windows_group_rows_and_give_the_trailing_hour_as_context() -> None:
    rows = every_10s(T0, 13 * 30)  # 65 minutes
    grouped = list(windows(rows))
    assert [start for start, _, _ in grouped] == [T0 + i * FIVE for i in range(13)]
    assert all(len(w) == 30 for _, w, _ in grouped)
    last_start, _, context = grouped[-1]
    assert context[0].event_time == last_start + FIVE - timedelta(minutes=60)
    assert context[-1].event_time == last_start + FIVE - timedelta(seconds=10)
    assert len(context) == 360


def test_window_with_too_few_rows_is_unobserved() -> None:
    rows = every_10s(T0, 14)
    assert window_features(rows, rows) == {}
    assert set(window_features(rows + every_10s(T0 + timedelta(seconds=140), 1), rows)) == set(
        FEATURES
    )


def test_cycle_features_count_load_starts_and_idle_pressure_drop() -> None:
    # Two load periods in 20 minutes; between them the motor is off and pressure falls.
    idle = [
        row(T0 + timedelta(seconds=10 * i), pressure=9.0 - 0.01 * i) for i in range(60)
    ]  # 10 min falling 0.06 bar per minute
    load = every_10s(T0 + timedelta(minutes=10), 30, load=True, current=5.9)
    idle2 = every_10s(T0 + timedelta(minutes=15), 30)
    load2 = every_10s(T0 + timedelta(minutes=20), 30, load=True, current=5.9)
    context = idle + load + idle2 + load2
    features = window_features(load2, context)
    assert features["load_starts_per_hour"] == pytest.approx(
        2 / (context[-1].event_time - T0).total_seconds() * 3600
    )
    assert features["load_fraction_1h"] == pytest.approx(60 / 150)
    assert features["dv_electric_fraction"] == 1.0
    assert features["motor_current_mean"] == pytest.approx(5.9)
    # idle pairs: 59 falling steps of 0.01 bar plus 29 flat ones, 88 steps of 10 s
    assert features["idle_pressure_slope"] == pytest.approx(-0.59 / (88 * 10 / 60))


def test_gaps_do_not_count_as_operation() -> None:
    before = every_10s(T0, 30)
    after = every_10s(T0 + timedelta(minutes=30), 30, load=True, current=5.9)
    features = window_features(after, before + after)
    assert features["load_starts_per_hour"] == 0.0  # the off-to-load change spans the gap
    assert features["idle_pressure_slope"] is None  # under 5 minutes of continuous idle time


def test_impute_and_envelope_score() -> None:
    assert impute({"a": None, "b": 2.0}, {"a": 1.5, "b": 9.0}) == {"a": 1.5, "b": 2.0}
    limits = {"a": Limits(0.0, 10.0, 10.0), "b": Limits(5.0, 6.0, 1.0)}
    assert envelope_score({"a": 5.0, "b": 5.5}, limits) == 0.0
    assert envelope_score({"a": 15.0, "b": 5.5}, limits) == pytest.approx(0.5)
    assert envelope_score({"a": 15.0, "b": 3.0}, limits) == pytest.approx(2.0)


def scored(*scores: float, start: datetime = T0) -> list[tuple[datetime, float]]:
    return [(start + i * FIVE, s) for i, s in enumerate(scores)]


def test_alert_raised_after_three_high_windows_and_cleared_after_six_low() -> None:
    alerts = find_alerts(scored(0, 1, 1, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1), 1.0)
    assert len(alerts) == 2
    first = alerts[0]
    assert (first.start, first.raised_at, first.end) == (T0 + FIVE, T0 + 4 * FIVE, T0 + 7 * FIVE)
    assert (first.first, first.last) == (1, 6)
    second = alerts[1]
    assert (second.first, second.last) == (13, 15)
    assert second.raised_at == second.end == T0 + 16 * FIVE


def test_two_high_windows_raise_nothing() -> None:
    assert find_alerts(scored(1, 1, 0, 1, 1, 0), 1.0) == []


def test_unobserved_window_breaks_the_run() -> None:
    windows_ = scored(1, 1) + scored(1, 1, start=T0 + 3 * FIVE)  # one window missing
    assert find_alerts(windows_, 1.0) == []


def test_long_gap_clears_an_open_alert_and_short_gap_does_not() -> None:
    short = scored(1, 1, 1) + scored(0, 1, start=T0 + 4 * FIVE)  # one missing window
    assert len(find_alerts(short, 1.0)) == 1
    assert find_alerts(short, 1.0)[0].end == T0 + 6 * FIVE
    long_gap = scored(1, 1, 1) + scored(1, 1, 1, start=T0 + 9 * FIVE)  # six missing windows
    alerts = find_alerts(long_gap, 1.0)
    assert len(alerts) == 2
    assert alerts[0].end == T0 + 3 * FIVE


def test_peak_covers_the_raising_run() -> None:
    assert find_alerts(scored(5, 2, 2), 1.0)[0].peak == 5


def test_tracker_saved_and_restored_each_window_gives_the_same_alerts() -> None:
    rng = random.Random(7)
    for _ in range(200):
        t, windows_ = T0, []
        for _ in range(rng.randint(0, 120)):
            t += FIVE * rng.choice([1] * 20 + [2, 3, 7, 8])  # some unobserved windows and gaps
            windows_.append((t, rng.random() * 1.6))
        live: list = []
        tracker = AlertTracker(1.0)
        for start, score in windows_:
            tracker = AlertTracker(1.0, json.loads(json.dumps(tracker.state())))
            live += tracker.add(start, score)
        assert live + tracker.finish() == find_alerts(windows_, 1.0)


def test_tracker_reports_the_open_alert_and_returns_it_when_cleared() -> None:
    tracker = AlertTracker(1.0)
    assert [tracker.add(s, v) for s, v in scored(1, 1, 1)] == [[], [], []]
    assert tracker.open is not None and tracker.open.raised_at == T0 + 3 * FIVE
    cleared = [tracker.add(s, v) for s, v in scored(0, 0, 0, 0, 0, 0, start=T0 + 3 * FIVE)]
    assert cleared[:5] == [[]] * 5
    assert cleared[5][0].end == T0 + 3 * FIVE
    assert tracker.open is None


def test_model_loads_and_scores_like_its_parts() -> None:
    detectors = model.load()
    assert detectors is not None
    assert (detectors.version, detectors.mode) == ("detectors-v1", "rules_and_isolation_forest")
    features = window_features(every_10s(T0, 30), every_10s(T0, 30))
    scores = detectors.score(features)
    x = impute(features, detectors.medians)
    assert scores["rule_baseline"] == envelope_score(x, detectors.limits)
    assert scores["isolation_forest"] == detectors.forest.score([x[n] for n in FEATURES])


def copy_model(tmp_path: Path) -> Path:
    for name in ("metadata.json", "isolation_forest.json"):
        shutil.copyfile(model.MODEL_DIR / name, tmp_path / name)
    return tmp_path


def test_changed_forest_file_leaves_the_rule_baseline_running(tmp_path: Path) -> None:
    directory = copy_model(tmp_path)
    with (directory / "isolation_forest.json").open("ab") as f:
        f.write(b" ")
    detectors = model.load(directory)
    assert detectors is not None
    assert detectors.mode == "rules_only"
    rows = every_10s(T0, 30)
    assert set(detectors.score(window_features(rows, rows))) == {"rule_baseline"}


def test_metadata_for_other_features_or_rules_turns_detection_off(tmp_path: Path) -> None:
    directory = copy_model(tmp_path)
    meta_file = directory / "metadata.json"
    meta = json.loads(meta_file.read_text())
    meta["alert_rules"]["raise_after_windows"] = 2
    meta_file.write_text(json.dumps(meta))
    assert model.load(directory) is None
    (directory / "metadata.json").unlink()
    assert model.load(directory) is None


def test_average_path_length() -> None:
    assert average_path_length(1) == 0.0
    assert average_path_length(2) == 1.0
    assert average_path_length(8) == pytest.approx(2 * (math.log(7) + 0.5772156649015329) - 1.75)


def test_forest_score_follows_the_isolation_forest_formula() -> None:
    # One tree: root splits feature 0 at 0.5; left is a leaf of 1 sample, right splits
    # feature 1 at 2.0 into leaves of 2 and 5 samples. Trained on 8 samples.
    tree = {
        "feature": [0, -2, 1, -2, -2],
        "threshold": [0.5, -2.0, 2.0, -2.0, -2.0],
        "left": [1, -1, 3, -1, -1],
        "right": [2, -1, 4, -1, -1],
        "samples": [8, 1, 7, 2, 5],
    }
    forest = Forest({"max_samples": 8, "trees": [tree, tree]})
    norm = average_path_length(8)
    assert forest.score([0.1, 9.0]) == pytest.approx(2 ** (-1 / norm))  # isolated at once
    assert forest.score([0.9, 1.0]) == pytest.approx(2 ** (-(2 + 1) / norm))
    assert forest.score([0.9, 3.0]) == pytest.approx(2 ** (-(2 + average_path_length(5)) / norm))


def test_forest_compares_inputs_as_float32() -> None:
    tree = {"feature": [0, -2, -2], "threshold": [0.1, -2.0, -2.0], "left": [1, -1, -1],
            "right": [2, -1, -1], "samples": [4, 1, 3]}  # fmt: skip
    forest = Forest({"max_samples": 4, "trees": [tree]})
    # 0.1 as float32 is slightly above 0.1, so it goes right, as in scikit-learn.
    assert forest.score([0.1]) == pytest.approx(
        2 ** (-(1 + average_path_length(3)) / average_path_length(4))
    )
