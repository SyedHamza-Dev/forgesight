"""Download the MetroPT-3 dataset from the UCI Machine Learning Repository into data/raw/.

    uv run python download_metropt3.py

Dataset: Davari, N., Veloso, B., Ribeiro, R., & Gama, J. (2021). MetroPT-3 Dataset.
UCI Machine Learning Repository. https://doi.org/10.24432/C5VW3R. License: CC BY 4.0.
The files are not committed to this repository (data/ is git-ignored).
"""

import hashlib
import sys
import urllib.request
import zipfile
from pathlib import Path

URL = "https://archive.ics.uci.edu/static/public/791/metropt+3+dataset.zip"
# Recorded from the first download on 2026-12-26; a change means the published file changed.
EXPECTED_SHA256 = "aab991a970e58210de853bb8078ce0e63abb4d9412fdc5c79792dae3d8e1721a"

RAW = Path(__file__).resolve().parents[1] / "data" / "raw"
ZIP_PATH = RAW / "metropt3.zip"
CHUNK = 1024 * 1024


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        while block := f.read(CHUNK):
            digest.update(block)
    return digest.hexdigest()


def download() -> None:
    RAW.mkdir(parents=True, exist_ok=True)
    partial = ZIP_PATH.with_suffix(".part")
    request = urllib.request.Request(URL, headers={"User-Agent": "forgesight-dataset-download"})
    with urllib.request.urlopen(request, timeout=60) as response, partial.open("wb") as out:
        received = 0
        while block := response.read(CHUNK):
            out.write(block)
            received += len(block)
            print(f"\r{received / CHUNK:,.0f} MB", end="", flush=True)
    print()
    partial.replace(ZIP_PATH)


def main() -> None:
    if not ZIP_PATH.exists():
        print(f"Downloading {URL}")
        download()
    actual = sha256(ZIP_PATH)
    print(f"{ZIP_PATH.name}: {ZIP_PATH.stat().st_size:,} bytes, sha256 {actual}")
    if EXPECTED_SHA256 and actual != EXPECTED_SHA256:
        sys.exit(f"Checksum mismatch: expected {EXPECTED_SHA256}. Delete the file and try again.")

    with zipfile.ZipFile(ZIP_PATH) as archive:
        for info in archive.infolist():
            print(f"  {info.filename}  {info.file_size:,} bytes")
        archive.extractall(RAW)
    print(f"Extracted to {RAW}")


if __name__ == "__main__":
    main()
