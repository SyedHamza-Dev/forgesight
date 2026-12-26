"""Data-quality exploration of MetroPT-3 (step 2.1). Reads the CSV in chunks.

    uv run python explore_metropt3.py

Sensor values are summarised for February and March only (training and validation months).
For April onwards (test months) only structure is checked: row counts, gaps, timestamp order,
missing or non-finite values and the set of digital values. Sensor behaviour around the reported
failures is not looked at here; that happens in M3, after the evaluation protocol is fixed.

Writes figures to docs/data/figures/ and prints the numbers used in docs/data/exploration-report.md.
"""

from collections import Counter
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CSV = ROOT / "data" / "raw" / "MetroPT3(AirCompressor).csv"
FIGURES = ROOT / "docs" / "data" / "figures"

ANALOG = ["TP2", "TP3", "H1", "DV_pressure", "Reservoirs", "Oil_temperature", "Motor_current"]
DIGITAL = [
    "COMP", "DV_eletric", "Towers", "MPG", "LPS", "Pressure_switch", "Oil_level", "Caudal_impulses",
]  # fmt: skip
UNITS = {c: "bar" for c in ANALOG[:5]} | {"Oil_temperature": "°C", "Motor_current": "A"}
DETAIL_END = pd.Timestamp("2020-04-01")  # values are summarised before this time only
GAP = pd.Timedelta(seconds=60)
CHUNK_ROWS = 200_000


def main() -> None:
    FIGURES.mkdir(parents=True, exist_ok=True)
    rows = 0
    first = last = None
    previous_time = None
    previous_index = None
    step_counts: Counter[int] = Counter()
    index_steps: Counter[int] = Counter()
    duplicates = backwards = 0
    gaps: list[tuple[pd.Timestamp, pd.Timestamp]] = []
    rows_per_day: Counter[pd.Timestamp] = Counter()
    missing = Counter()
    non_finite = Counter()
    digital_values: dict[str, set[float]] = {c: set() for c in DIGITAL}
    detail_parts: list[pd.DataFrame] = []

    for chunk in pd.read_csv(CSV, chunksize=CHUNK_ROWS, parse_dates=["timestamp"]):
        chunk = chunk.rename(columns={chunk.columns[0]: "row"})
        rows += len(chunk)
        times = chunk["timestamp"]
        first = times.iloc[0] if first is None else first
        last = times.iloc[-1]

        # Steps between consecutive rows, including across chunk borders.
        t = times.to_numpy()
        steps = np.diff(t).astype("timedelta64[s]").astype(int)
        idx_steps = np.diff(chunk["row"].to_numpy())
        if previous_time is not None:
            steps = np.insert(steps, 0, int((times.iloc[0] - previous_time).total_seconds()))
            idx_steps = np.insert(idx_steps, 0, chunk["row"].iloc[0] - previous_index)
            gap_starts = np.insert(t[:-1], 0, np.datetime64(previous_time))
        else:
            gap_starts = t[:-1]
        gap_ends = t[-len(steps) :] if len(steps) else t[:0]
        step_counts.update(steps.tolist())
        index_steps.update(idx_steps.tolist())
        duplicates += int((steps == 0).sum())
        backwards += int((steps < 0).sum())
        for start, end, s in zip(gap_starts, gap_ends, steps, strict=True):
            if s > GAP.total_seconds():
                gaps.append((pd.Timestamp(start), pd.Timestamp(end)))
        previous_time, previous_index = times.iloc[-1], chunk["row"].iloc[-1]

        rows_per_day.update(times.dt.floor("D").value_counts().to_dict())
        for column in ANALOG + DIGITAL:
            values = chunk[column]
            missing[column] += int(values.isna().sum())
            non_finite[column] += int((~np.isfinite(values.dropna())).sum())
        for column in DIGITAL:
            digital_values[column].update(chunk[column].dropna().unique().tolist())

        detail = chunk[times < DETAIL_END]
        if len(detail):
            detail_parts.append(detail[["timestamp", *ANALOG, *DIGITAL]])

    detail = pd.concat(detail_parts, ignore_index=True)
    report(rows, first, last, step_counts, index_steps, duplicates, backwards, gaps,
           rows_per_day, missing, non_finite, digital_values, detail)  # fmt: skip


def report(rows, first, last, step_counts, index_steps, duplicates, backwards, gaps,
           rows_per_day, missing, non_finite, digital_values, detail) -> None:  # fmt: skip
    print(f"rows: {rows:,}")
    print(f"first: {first}   last: {last}")
    print("most common steps between rows (seconds: count):")
    for step, count in step_counts.most_common(8):
        print(f"  {step}: {count:,}")
    print(f"index column steps: {index_steps.most_common(5)}")
    print(f"duplicate timestamps: {duplicates:,}   backwards steps: {backwards:,}")

    durations = sorted(((e - s), s, e) for s, e in gaps)
    total_gap = sum((d for d, _, _ in durations), pd.Timedelta(0))
    print(f"gaps longer than {GAP}: {len(gaps):,}, total {total_gap}")
    print("longest gaps:")
    for d, s, e in reversed(durations[-12:]):
        print(f"  {s} -> {e}  ({d})")
    by_month = Counter()
    for d, s, _ in durations:
        by_month[s.strftime("%Y-%m")] += d.total_seconds() / 3600
    print("gap hours by month:", {m: round(h, 1) for m, h in sorted(by_month.items())})
    short = Counter(min(int(d.total_seconds() // 60), 60) for d, _, _ in durations)
    print("gap length histogram (minutes, 60 means 60+):", dict(sorted(short.items())))

    print("missing values:", {c: n for c, n in missing.items() if n} or "none")
    print("non-finite values:", {c: n for c, n in non_finite.items() if n} or "none")
    print("digital values:", {c: sorted(v) for c, v in digital_values.items()})

    print(f"\nFebruary and March ({len(detail):,} rows), analog sensors:")
    summary = detail[ANALOG].describe(percentiles=[0.01, 0.5, 0.99]).T
    print(summary[["min", "1%", "50%", "99%", "max", "mean"]].round(3).to_string())
    print("\nFebruary and March, share of rows where each digital signal is 1:")
    print(detail[DIGITAL].mean().round(3).to_string())
    modes(detail)
    figures(rows_per_day, durations, detail)


def modes(detail: pd.DataFrame) -> None:
    # Bands read from the histogram (the data description's 4 / 7 / 9 A did not match):
    # off near 0 A, offloaded near 3.8 A, loaded 4.5 to 6.6 A. Starts are too short to show at 10 s.
    current = detail["Motor_current"]
    bins = [-np.inf, 1, 4.5, 7.0, np.inf]
    labels = ["< 1 A (off)", "1-4.5 A (offloaded)", "4.5-7 A (loaded)", "> 7 A"]
    band = pd.cut(current, bins=bins, labels=labels)
    shares = band.value_counts(normalize=True).sort_index()
    print("\nFebruary and March, motor current bands:")
    print((shares * 100).round(1).astype(str).add(" %").to_string())
    print("Share of rows with DV_eletric == 1, per band (load signal):")
    print(detail.groupby(band, observed=False)["DV_eletric"].mean().round(3).to_string())
    print("Share of rows with COMP == 1, per band (no air intake):")
    print(detail.groupby(band, observed=False)["COMP"].mean().round(3).to_string())
    medians = detail.groupby("DV_eletric")["Motor_current"].median().round(2).to_dict()
    print("Median current by DV_eletric:", medians)


def figures(rows_per_day: Counter, durations, detail: pd.DataFrame) -> None:
    days = pd.Series(rows_per_day).sort_index()
    fig, ax = plt.subplots(figsize=(10, 3))
    ax.bar(days.index, days.to_numpy() / 8640 * 100, width=1.0, color="#0094a0")
    ax.set_ylabel("Coverage (%)")
    ax.set_title("Rows per day, as a share of one row every 10 s")
    ax.set_ylim(0, 110)
    fig.tight_layout()
    fig.savefig(FIGURES / "coverage-per-day.png", dpi=120)
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(6, 3))
    ax.hist(detail["Motor_current"], bins=120, color="#0094a0")
    ax.set_yscale("log")
    ax.set_xlabel("Motor current (A)")
    ax.set_ylabel("Rows (log scale)")
    ax.set_title("Motor current, February and March")
    fig.tight_layout()
    fig.savefig(FIGURES / "motor-current-histogram.png", dpi=120)
    plt.close(fig)

    when = detail["timestamp"]
    day = detail[(when >= "2020-02-10 06:00") & (when < "2020-02-10 09:00")]
    panels = [["TP2", "TP3", "Reservoirs"], ["Motor_current"], ["Oil_temperature"]]
    fig, axes = plt.subplots(3, 1, figsize=(10, 6), sharex=True)
    for ax, columns in zip(axes, panels, strict=True):
        for column in columns:
            ax.plot(day["timestamp"], day[column], linewidth=1, label=f"{column} ({UNITS[column]})")
        ax.legend(loc="upper right", fontsize=8)
    axes[0].set_title("Three hours on 2020-02-10 (UTC assumed)")
    fig.tight_layout()
    fig.savefig(FIGURES / "sample-three-hours.png", dpi=120)
    plt.close(fig)
    print(f"\nfigures written to {FIGURES}")


if __name__ == "__main__":
    main()
