"""Step 3.3: material for the evaluation report (evaluation protocol, section 8 and exploration
questions 5 and 6). Runs after the one-time test run; reads the frozen results and changes nothing
in them.

    docker run --rm -v "${PWD}:/repo" forgesight-experiments python review_alerts.py

Prints, and draws:
- every unconfirmed alert, with overlapping alerts of both detectors merged into episodes; one
  figure each in experiments/output/review/ (git-ignored), two examples in docs/ml/figures/;
- stretches where every analog value is frozen;
- all start-ups from a low tank after a gap, with the time to refill from 4 to 8 bar, for the
  February and March periods outside the suspicious ones and for the test period;
- operation in the 24 hours before each reported failure, and a figure per failure.
"""

import json
from datetime import datetime, timedelta

import matplotlib
import numpy as np
import pandas as pd

from detection_common import (
    FEATURES,
    MODEL_DIR,
    ROOT,
    TEST,
    TRAIN,
    VALIDATION,
    WINDOW,
    impute,
    read_rows,
    window_table,
)
from evaluate_test import EARLY, FAILURES
from train_detectors import SUSPICIOUS

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

RESULTS = ROOT / "docs" / "ml" / "evaluation-results.json"
OUTPUT = ROOT / "experiments" / "output" / "review"
FIGURES = ROOT / "docs" / "ml" / "figures"
MARGIN = timedelta(hours=6)
GAP = timedelta(minutes=10)
CONTINUOUS = timedelta(minutes=1)
SIGNALS = ["reservoirs_bar", "tp2_bar", "motor_current_a", "oil_temperature_c"]
ANALOG = [*SIGNALS, "tp3_bar", "h1_bar", "dv_pressure_bar"]
LOW_TANK_BAR = 6.0
# Episodes drawn into the docs, by start time.
EXAMPLES = {
    datetime(2020, 5, 1, 21, 25): "review-start-up.png",
    datetime(2020, 6, 22, 15, 10): "review-frozen-values.png",
}


def main() -> None:
    results = json.loads(RESULTS.read_text())
    meta = json.loads((MODEL_DIR / "metadata.json").read_text())
    normal = pd.DataFrame(read_rows(TRAIN[0], VALIDATION[1]))
    ranges = {s: normal[s].quantile([0.01, 0.99]).tolist() for s in SIGNALS}
    rows = pd.DataFrame(read_rows(TEST[0] - EARLY, TEST[1]))
    OUTPUT.mkdir(parents=True, exist_ok=True)

    print("stretches of 30 minutes or more with every analog value unchanged:")
    for label, frame in (("February-March", normal), ("test", rows)):
        for s, e in frozen_runs(frame):
            print(f"  {label}: {s} to {e} ({(e - s) / timedelta(hours=1):.1f} h)")

    print(f"\nstart-ups after a gap over {GAP} with the tank below {LOW_TANK_BAR} bar:")
    print("  period          resumed               tank  oil   4->8 bar min  current")
    found = {
        "Feb-Mar (clean)": [r for r in start_ups(normal) if not in_suspicious(r["resumed"])],
        "test": [r for r in start_ups(rows) if r["resumed"] >= TEST[0]],
    }
    for label, runs in found.items():
        for r in runs:
            print(f"  {label:15s} {r['resumed']}  {r['tank']:4.2f} {r['oil']:5.1f} "
                  f"{r['fill_min']:12.1f}  {r['current']:6.2f}")  # fmt: skip

    print("\noperation before each reported failure (6-hour blocks):")
    for i, (s, e, _) in enumerate(FAILURES, 1):
        print(f"  failure {i} ({s} to {e}): during {block(rows, s, e)}")
        for hours in (24, 18, 12, 6):
            a, b = s - timedelta(hours=hours), s - timedelta(hours=hours - 6)
            print(f"    {hours:2d} to {hours - 6:2d} h before: {block(rows, a, b)}")
        draw(rows, s - EARLY, e + MARGIN, ranges, FIGURES / f"failure-{i}.png",
             f"Reported failure {i}: {s} to {e}, with the 24 hours before",
             failure=(s, e), alerts=linked_alerts(results, s, e))  # fmt: skip

    print_episodes(results, meta, rows, ranges)
    print(f"\nfigures in {OUTPUT} and {FIGURES}")


def in_suspicious(t: datetime) -> bool:
    return any(s <= t < e for s, e in SUSPICIOUS)


def frozen_runs(frame: pd.DataFrame, minimum=timedelta(minutes=30)):
    """Periods in which consecutive rows repeat every analog value."""
    same = frame[ANALOG].diff().abs().sum(axis=1, min_count=1).eq(0)
    run_id = (~same).cumsum()
    runs = []
    for _, group in frame[same].groupby(run_id[same]):
        start = frame.event_time[group.index[0] - 1]  # the row being repeated
        end = group.event_time.iloc[-1]
        if end - start >= minimum:
            runs.append((start, end))
    return runs


def start_ups(frame: pd.DataFrame) -> list[dict]:
    """Every return of data after a gap with a low tank, and how long the tank took to go from
    4 to 8 bar in the continuous data that follows."""
    frame = frame.reset_index(drop=True)
    steps = frame.event_time.diff()
    found = []
    for i in frame.index[(steps > GAP) & (frame.reservoirs_bar < LOW_TANK_BAR)]:
        after = frame.iloc[i : i + 360]
        unbroken = (after.event_time.diff().fillna(pd.Timedelta(0)) <= CONTINUOUS).cumprod()
        after = after[unbroken.astype(bool)]
        reach = {p: after[after.reservoirs_bar >= p].event_time for p in (4, 8)}
        if reach[4].empty or reach[8].empty:
            continue
        filling = after[after.event_time <= reach[8].iloc[0]]
        found.append({
            "resumed": frame.event_time[i],
            "tank": frame.reservoirs_bar[i],
            "oil": frame.oil_temperature_c[i],
            "fill_min": (reach[8].iloc[0] - reach[4].iloc[0]) / timedelta(minutes=1),
            "current": filling.motor_current_a[filling.dv_electric].median(),
        })  # fmt: skip
    return found


def block(rows: pd.DataFrame, start: datetime, end: datetime) -> str:
    part = rows[(rows.event_time >= start) & (rows.event_time < end)]
    if len(part) < 30:
        return f"{len(part)} rows"
    hours = len(part) * 10 / 3600
    starts = (part.dv_electric & ~part.dv_electric.shift(fill_value=True)
              & (part.event_time.diff() <= CONTINUOUS)).sum()  # fmt: skip
    frozen = part[ANALOG].diff().abs().sum(axis=1, min_count=1).eq(0).mean()
    return (f"{hours:4.1f} h of data, loaded {part.dv_electric.mean():.2f}, "
            f"load starts per hour {starts / hours:4.1f}, frozen {frozen:.2f}, "
            f"tank median {part.reservoirs_bar.median():.2f} bar, "
            f"oil mean {part.oil_temperature_c.mean():.1f} °C")  # fmt: skip


def linked_alerts(results: dict, s: datetime, e: datetime) -> list[tuple[datetime, datetime]]:
    spans = []
    for d in results["detectors"].values():
        for a in d["alerts"]:
            start, end = datetime.fromisoformat(a["start"]), datetime.fromisoformat(a["end"])
            if start <= e + MARGIN and end > s - EARLY:
                spans.append((start, end))
    return spans


def merge(results: dict) -> list[dict]:
    spans = []
    for name, d in results["detectors"].items():
        for a in d["alerts"]:
            if a["class"] == "unconfirmed":
                spans.append((datetime.fromisoformat(a["start"]),
                              datetime.fromisoformat(a["end"]), name))  # fmt: skip
    spans.sort()
    episodes: list[dict] = []
    for start, end, name in spans:
        if episodes and start <= episodes[-1]["end"]:
            episodes[-1]["end"] = max(episodes[-1]["end"], end)
            episodes[-1]["detectors"].add(name)
        else:
            episodes.append({"start": start, "end": end, "detectors": {name}})
    for ep in episodes:
        ep["detectors"] = sorted(ep["detectors"])
    return episodes


def print_episodes(results, meta, rows, ranges) -> None:
    episodes = merge(results)
    table = dict(window_table(*TEST))
    print(f"\n{len(episodes)} episodes from unconfirmed alerts")
    for number, ep in enumerate(episodes, 1):
        start, end = ep["start"], ep["end"]
        inside = rows[(rows.event_time >= start) & (rows.event_time < end)]
        before = rows[rows.event_time < start + WINDOW].event_time
        outside = {
            s: f"{inside[s].min():.2f}..{inside[s].max():.2f}"
            for s in SIGNALS
            if inside[s].min() < ranges[s][0] or inside[s].max() > ranges[s][1]
        }
        frozen = inside[ANALOG].diff().abs().sum(axis=1, min_count=1).eq(0).iloc[1:].mean()
        motor_off_loaded = (inside.dv_electric & (inside.motor_current_a < 1.0)).mean()
        print(f"\nE{number:02d} {start} to {end} ({(end - start) / timedelta(minutes=1):.0f} min) "
              f"detectors: {', '.join(ep['detectors'])}")  # fmt: skip
        print(f"  {resumed_after_gap(before) or 'no gap in the 2 hours before'}")
        print(f"  loaded share {inside.dv_electric.mean():.2f}, LPS rows {int(inside.lps.sum())}, "
              f"frozen rows {frozen:.2f}, loaded with motor off {motor_off_loaded:.2f}, "
              f"oil at start {inside.oil_temperature_c.iloc[0]:.1f} °C")  # fmt: skip
        print(f"  outside Feb-Mar 1-99% range: {outside or 'none'}")
        print(f"  features furthest outside envelope: {top_features(table, start, end, meta)}")
        title = f"E{number:02d}: {start} to {end} ({', '.join(ep['detectors'])})"
        draw(rows, start - MARGIN, end + MARGIN, ranges, OUTPUT / f"E{number:02d}.png", title,
             alerts=[(start, end)])  # fmt: skip
        if start in EXAMPLES:
            draw(rows, start - MARGIN, end + MARGIN, ranges, FIGURES / EXAMPLES[start], title,
                 alerts=[(start, end)])  # fmt: skip


def resumed_after_gap(before: pd.Series) -> str | None:
    """Gap length and time since data resumed, if the alert starts within 2 hours of the end of
    a gap over 10 minutes."""
    steps = before.diff()
    gaps = steps[steps > GAP]
    if gaps.empty:
        return None
    since = before.max() - before[gaps.index[-1]]
    if since > timedelta(hours=2):
        return None
    return f"{gaps.iloc[-1]} gap, data resumed {since} before the alert's first window ended"


def top_features(table, start, end, meta) -> str:
    worst: dict[str, float] = {}
    limits = meta["rule_baseline"]["limits"]
    t = start
    while t < end:
        if t in table:
            values = impute(table[t], meta["medians"])
            for name in FEATURES:
                lim = limits[name]
                d = max(0.0, (lim["low"] - values[name]) / lim["span"],
                        (values[name] - lim["high"]) / lim["span"])  # fmt: skip
                worst[name] = max(worst.get(name, 0.0), d)
        t += WINDOW
    ranked = sorted(((d, n) for n, d in worst.items() if d > 0), reverse=True)[:3]
    return ", ".join(f"{n} {d:.1f}" for d, n in ranked) or "none"


def draw(rows, lo, hi, ranges, path, title, failure=None, alerts=()) -> None:
    part = rows[(rows.event_time >= lo) & (rows.event_time < hi)].copy()
    # Leave gaps empty: lines break after a step over a minute, and the on/off areas drop to
    # zero on the last row before such a step.
    breaks = part.event_time.diff() > CONTINUOUS
    part.loc[breaks, SIGNALS] = np.nan
    before_gap = breaks.shift(-1, fill_value=False)
    loaded = part.dv_electric.astype(float).where(~before_gap, 0.0)
    lps = part.lps.astype(float).where(~before_gap, 0.0)
    fig, axes = plt.subplots(len(SIGNALS) + 1, 1, figsize=(10, 7), sharex=True)
    for ax, s in zip(axes, SIGNALS, strict=False):
        ax.plot(part.event_time, part[s], color="#0094a0", linewidth=1)
        ax.axhspan(*ranges[s], color="#e5e5e5", zorder=0)
        ax.set_title(f"{s} (grey: February-March 1-99%)", fontsize=9, loc="left")
    axes[-1].fill_between(part.event_time, loaded, step="post", color="#0094a0", alpha=0.6,
                          linewidth=0, label="loaded")  # fmt: skip
    axes[-1].fill_between(part.event_time, lps * 0.5, step="post", color="#c0392b", alpha=0.8,
                          linewidth=0, label="LPS on (drawn half height)")  # fmt: skip
    axes[-1].set_title("On/off: loaded (DV_eletric) and low-pressure switch (LPS)", fontsize=9,
                       loc="left")  # fmt: skip
    axes[-1].set_yticks([0, 1], ["off", "on"])
    axes[-1].legend(loc="upper right", fontsize=8)
    for ax in axes:
        if failure:
            ax.axvspan(failure[0] - EARLY, failure[0], color="#f2c94c", alpha=0.25, linewidth=0)
            ax.axvspan(*failure, color="#c0392b", alpha=0.15, linewidth=0)
        for start, end in alerts:
            ax.axvspan(start, end, color="#d9822b", alpha=0.25, linewidth=0)
        ax.set_xlim(lo, hi)
    legend = "orange: alert"
    if failure:
        legend += "; yellow: 24 h before; red: reported failure"
    fig.suptitle(f"{title}\n({legend}; times UTC assumed)", fontsize=10)
    fig.tight_layout()
    fig.savefig(path, dpi=90)
    plt.close(fig)


if __name__ == "__main__":
    main()
