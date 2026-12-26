# Experiments

Dataset exploration now, model experiments in M3. A separate uv project, so pandas and matplotlib
stay out of the backend. Run from this folder:

```bash
uv sync
uv run python download_metropt3.py   # about 218 MB into ../data/raw/, checksum verified
uv run python explore_metropt3.py    # prints the numbers in docs/data/exploration-report.md, writes its figures
```

The dataset is MetroPT-3 (Davari et al., 2021, UCI, CC BY 4.0). It is downloaded, never committed.
