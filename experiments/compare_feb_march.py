"""Daily operating summary for February and March (step 3.2): why March looks unusual to a
detector fitted on February. Reads February and March only.

    docker run --rm -v "${PWD}:/repo" forgesight-experiments python compare_feb_march.py

Writes docs/ml/figures/feb-march-daily.png and prints the daily table.
"""

import matplotlib
import pandas as pd

from detection_common import ROOT, TRAIN, VALIDATION, read_rows

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

FIGURES = ROOT / "docs" / "ml" / "figures"


def main() -> None:
    rows = pd.DataFrame(read_rows(TRAIN[0], VALIDATION[1]))
    rows["day"] = rows["event_time"].dt.floor("D")
    rows["load_start"] = rows["dv_electric"] & ~rows["dv_electric"].shift(fill_value=False)
    daily = rows.groupby("day").agg(
        hours=("event_time", lambda t: len(t) * 10 / 3600),
        oil_temperature_c=("oil_temperature_c", "mean"),
        load_share=("dv_electric", "mean"),
        load_starts=("load_start", "sum"),
        caudal_share=("caudal_impulses", "mean"),
    )
    daily["load_starts_per_hour"] = daily["load_starts"] / daily["hours"]
    # Days without data (29 February) stay empty, so lines break there.
    daily = daily.reindex(pd.date_range(daily.index.min(), daily.index.max(), freq="D"))
    pd.set_option("display.width", 120)
    print(daily.round(3).to_string())

    panels = [
        ("oil_temperature_c", "Oil temperature, daily mean (°C)"),
        ("load_share", "Share of rows loaded (DV_eletric = 1)"),
        ("load_starts_per_hour", "Load starts per hour of data"),
        ("caudal_share", "Share of rows with Caudal_impulses = 1"),
        ("hours", "Hours of data per day"),
    ]
    fig, axes = plt.subplots(len(panels), 1, figsize=(10, 9), sharex=True)
    for ax, (column, title) in zip(axes, panels, strict=True):
        ax.plot(daily.index, daily[column], color="#0094a0", linewidth=2, marker="o", markersize=3)
        ax.axvline(VALIDATION[0], color="#444444", linewidth=1, linestyle="--")
        ax.set_title(title, fontsize=10, loc="left")
        ax.grid(axis="y", color="#e5e5e5", linewidth=0.8)
        ax.spines[["top", "right"]].set_visible(False)
    axes[0].text(VALIDATION[0], axes[0].get_ylim()[1], " March →", va="top", fontsize=9)
    fig.tight_layout()
    FIGURES.mkdir(parents=True, exist_ok=True)
    fig.savefig(FIGURES / "feb-march-daily.png", dpi=110)
    print(f"figure written to {FIGURES / 'feb-march-daily.png'}")


if __name__ == "__main__":
    main()
