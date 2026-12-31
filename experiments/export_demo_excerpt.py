"""Copy the afternoon of a real air leak out of MetroPT-3 for the demonstration replay (M8).

    python export_demo_excerpt.py

Writes the rows of 15 July 2020, 12:20 to 20:00, unchanged to backend/demo/leak-2020-07-15.csv, so
that `python -m app.cli demo` works without downloading the whole dataset. For display only:
nothing is chosen or tuned with it. Standard library only, so it also runs without this project's
environment.

Dataset: Davari, N., Veloso, B., Ribeiro, R., & Gama, J. (2021). MetroPT-3 Dataset.
UCI Machine Learning Repository. https://doi.org/10.24432/C5VW3R. License: CC BY 4.0.
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CSV_PATH = ROOT / "data" / "raw" / "MetroPT3(AirCompressor).csv"
OUT_PATH = ROOT / "backend" / "demo" / "leak-2020-07-15.csv"
FIRST, END = "2020-07-15 12:20", "2020-07-15 20:00"


def main() -> None:
    with CSV_PATH.open(encoding="utf-8") as file:
        lines = [next(file)]  # the header
        for line in file:
            timestamp = line.split(",", 2)[1]
            if timestamp >= END:
                break
            if timestamp >= FIRST:
                lines.append(line)
    OUT_PATH.write_text("".join(lines), encoding="utf-8", newline="\n")
    print(f"{len(lines) - 1} rows, {OUT_PATH.stat().st_size} bytes: {OUT_PATH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
