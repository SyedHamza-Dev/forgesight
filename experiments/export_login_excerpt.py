"""Export the short piece of MetroPT-3 that the sign-in page replays (M8).

    python export_login_excerpt.py

Averages a few hours of 15 July 2020, the day of the fourth reported air leak, into
web/src/app/login/leak-excerpt.json. For display only: nothing is chosen or tuned with it.
Standard library only, so it also runs without this project's environment.

Dataset: Davari, N., Veloso, B., Ribeiro, R., & Gama, J. (2021). MetroPT-3 Dataset.
UCI Machine Learning Repository. https://doi.org/10.24432/C5VW3R. License: CC BY 4.0.
"""

import csv
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CSV_PATH = ROOT / "data" / "raw" / "MetroPT3(AirCompressor).csv"
OUT_PATH = ROOT / "web" / "src" / "app" / "login" / "leak-excerpt.json"

DAY = datetime(2020, 7, 15)
# (from, to, seconds per point). Fine before and after the leak, where the compressor starts and
# stops every few minutes; coarse during it, where it runs without a break.
PHASES = [
    (DAY.replace(hour=13, minute=20), DAY.replace(hour=14, minute=34), 30),
    (DAY.replace(hour=14, minute=34), DAY.replace(hour=18, minute=44), 120),
    (DAY.replace(hour=18, minute=44), DAY.replace(hour=19, minute=40), 30),
]
# Name in the page's Frame, column in the file, digits kept.
COLUMNS = [
    ("load", "DV_eletric", 2),
    ("towerTwo", "Towers", 2),
    ("motorA", "Motor_current", 2),
    ("oilC", "Oil_temperature", 1),
    ("tankBar", "Reservoirs", 2),
    ("panelBar", "TP3", 2),
]


def bucket_start(time: datetime) -> datetime | None:
    for start, end, seconds in PHASES:
        if start <= time < end:
            return start + timedelta(
                seconds=int((time - start).total_seconds()) // seconds * seconds
            )
    return None


def main() -> None:
    first, last = PHASES[0][0].isoformat(" "), PHASES[-1][1].isoformat(" ")
    buckets: dict[datetime, list[dict[str, str]]] = {}
    with CSV_PATH.open(newline="") as file:
        for row in csv.DictReader(file):
            stamp = row["timestamp"]
            if stamp < first:
                continue
            if stamp >= last:
                break
            start = bucket_start(datetime.fromisoformat(stamp))
            if start is not None:
                buckets.setdefault(start, []).append(row)

    rows = []
    for start in sorted(buckets):
        readings = buckets[start]
        values = [
            round(sum(float(r[column]) for r in readings) / len(readings), digits)
            for _, column, digits in COLUMNS
        ]
        # The dataset has no time zone; its times are shown as UTC, as everywhere else.
        rows.append([int(start.replace(tzinfo=UTC).timestamp()), *values])

    header = {
        "source": "MetroPT-3 dataset, UCI Machine Learning Repository, CC BY 4.0",
        "written_by": "experiments/export_login_excerpt.py",
        "columns": ["t", *(name for name, _, _ in COLUMNS)],
    }
    lines = ",\n".join(json.dumps(row, separators=(",", ":")) for row in rows)
    text = json.dumps(header, indent=2)[:-2] + ',\n  "rows": [\n' + lines + "\n  ]\n}\n"
    json.loads(text)
    OUT_PATH.write_text(text, encoding="utf-8", newline="\n")
    print(f"{len(rows)} points, {len(text)} bytes: {OUT_PATH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
