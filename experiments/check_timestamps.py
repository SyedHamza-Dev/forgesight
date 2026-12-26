"""Timestamp checks before fixing the M3 window size (step 3.1). Reads only the index and
timestamp columns, in chunks; no sensor value is read.

    uv run python check_timestamps.py

Checks: steps between rows, duplicates and backward steps, gaps in the device's row counter,
signs of daylight-saving shifts, rows per 5- and 10-minute window, and how many rows exist in and
just before each reported failure window (counts only).
"""

from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
CSV = ROOT / "data" / "raw" / "MetroPT3(AirCompressor).csv"
CHUNK_ROWS = 200_000

# Reported failures (UCI page), as written there; same clock as the CSV is assumed.
FAILURES = [
    ("2020-04-18 00:00", "2020-04-18 23:59"),
    ("2020-05-29 23:30", "2020-05-30 06:00"),
    ("2020-06-05 10:00", "2020-06-07 14:30"),
    ("2020-07-15 14:30", "2020-07-15 19:00"),
]
# Portugal switches clocks at 01:00 UTC on these days (Lisbon time 01:00 -> 02:00 in spring).
DST_CHANGES = [pd.Timestamp("2020-03-29 01:00")]
WINDOWS = ["5min", "10min"]


def main() -> None:
    times = []
    counter_steps: Counter[int] = Counter()
    previous_counter = None
    for chunk in pd.read_csv(CSV, chunksize=CHUNK_ROWS, usecols=[0, 1], parse_dates=["timestamp"]):
        counter = chunk.iloc[:, 0].to_numpy()
        steps = np.diff(counter)
        if previous_counter is not None:
            steps = np.insert(steps, 0, counter[0] - previous_counter)
        counter_steps.update(steps.tolist())
        previous_counter = counter[-1]
        times.append(chunk["timestamp"].to_numpy())
    t = pd.DatetimeIndex(np.concatenate(times))  # about 12 MB: timestamps only

    print(f"rows: {len(t):,}   first: {t[0]}   last: {t[-1]}")
    print(f"timezone in file: {t.tz or 'none (naive timestamps)'}")
    steps = np.diff(t.to_numpy()).astype("timedelta64[s]").astype(int)
    print(f"duplicates: {(steps == 0).sum():,}   backward steps: {(steps < 0).sum():,}")
    regular = np.isin(steps, [9, 10, 11]).sum()
    print(f"steps of 9-11 s: {regular:,} ({regular / len(steps):.2%})")
    irregular = (steps > 11) & (steps <= 60)
    print(f"steps of 12-60 s (irregular, not a gap): {irregular.sum():,}")
    print(f"steps over 60 s (gaps): {(steps > 60).sum():,}")
    print("row counter steps (most common):", counter_steps.most_common(6))
    counter_jumps = sum(n for s, n in counter_steps.items() if s != 10)
    print(f"row counter steps other than 10: {counter_jumps:,}")

    for change in DST_CHANGES:
        near = (t >= change - pd.Timedelta(hours=3)) & (t <= change + pd.Timedelta(hours=3))
        idx = np.flatnonzero(near)
        if len(idx) < 2:
            print(f"DST {change}: no data within 3 h")
            continue
        local_steps = steps[idx[0] : idx[-1]]
        big = local_steps.max()
        at = t[idx[0] + int(local_steps.argmax())]
        print(f"DST {change}: {len(idx)} rows within 3 h, largest step {big} s at {at}")
    # A clock shift would show up as a backward step (autumn) or a 3600 s jump (spring).
    jumps = np.flatnonzero((steps >= 3590) & (steps <= 3610))
    print("steps of about one hour:", [str(t[i]) for i in jumps] or "none")

    for size in WINDOWS:
        per_window = pd.Series(1, index=t).resample(size).sum()
        full = int(pd.Timedelta(size).total_seconds() // 10)
        observed = per_window[per_window > 0]
        print(f"\n{size} windows: {len(per_window):,} in range, {len(observed):,} with any row")
        shares = {f">= {p:.0%} of {full}": (observed >= full * p).mean() for p in (0.5, 0.8, 0.95)}
        print("  of windows with data:", {k: f"{v:.2%}" for k, v in shares.items()})
        print("  rows per window (with data), quantiles:",
              observed.quantile([0.01, 0.05, 0.5, 0.95, 0.99]).to_dict())  # fmt: skip

    print("\nrows in and before each reported failure window (counts only):")
    for start, end in FAILURES:
        s, e = pd.Timestamp(start), pd.Timestamp(end)
        inside = ((t >= s) & (t <= e)).sum()
        before = ((t >= s - pd.Timedelta(hours=24)) & (t < s)).sum()
        span = (e - s).total_seconds() / 10
        print(f"  {start} to {end}: {inside:,} rows (full would be {span:,.0f}); "
              f"24 h before: {before:,} of 8,640")  # fmt: skip


if __name__ == "__main__":
    main()
