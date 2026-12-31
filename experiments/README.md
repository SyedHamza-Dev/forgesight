# Experiments

Dataset exploration and the M3 detection experiments. A separate uv project, so pandas,
matplotlib and scikit-learn stay out of the backend.

## Exploration (runs on the host)
From this folder:

```bash
uv sync
uv run python download_metropt3.py   # about 218 MB into ../data/raw/, checksum verified
uv run python explore_metropt3.py    # prints the numbers in docs/data/exploration-report.md, writes its figures
uv run python check_timestamps.py    # timestamp checks behind docs/ml/evaluation-protocol.md (no sensor values)
uv run python export_login_excerpt.py  # the few hours of 15 July 2020 that the sign-in page replays (M8)
uv run python export_demo_excerpt.py   # the same afternoon, every reading, for `app.cli demo` (M8)
```

## Detection experiments (run in Docker)
Windows Smart App Control blocks some of scikit-learn's unsigned DLLs on the development laptop,
so these scripts run in a Linux container, which also gives every machine the same environment.
From the repository root, after the download above (PowerShell):

```powershell
docker build -t forgesight-experiments experiments
docker run --rm -v "${PWD}:/repo" forgesight-experiments python compare_feb_march.py
docker run --rm -v "${PWD}:/repo" forgesight-experiments python train_detectors.py
```

- `compare_feb_march.py`: daily February and March summary, `docs/ml/figures/feb-march-daily.png`.
- `train_detectors.py`: fits both detectors on February, chooses thresholds on March, and writes
  `backend/models/detectors-v1/` (Isolation Forest exported as JSON, plus `metadata.json`) and
  `docs/ml/figures/validation-scores.png`. Numbers are in `docs/ml/validation-report.md`.
- `evaluate_test.py`: the one-time test evaluation. `--dry-run` checks it on March with pretend
  failures; without a flag it runs once on April to August (clean commit only) and writes
  `docs/ml/evaluation-results.json`; `--reproduce` reruns it and compares with that file.
- `review_alerts.py`: the owner review of test alerts after the evaluation. Prints frozen-value
  runs, start-up refill times, the hours before each failure and the merged alert episodes; draws
  the figures in `docs/ml/figures/` and one chart per episode in `output/review/` (not committed).
  It does not change any frozen result. Slow: about 10 minutes.

## The story in one notebook
[`story.ipynb`](story.ipynb) tells the data and the results from beginning to end, with its figures
saved inside, so it can be read on GitHub without running anything. It repeats no experiment: the test
results come from `docs/ml/evaluation-results.json`. To run it again (PowerShell, after the download
and the image build above):

```powershell
docker run --rm -v "${PWD}:/repo" forgesight-experiments sh -c "uv sync --frozen --no-dev --group notebook --no-install-project && jupyter execute --inplace story.ipynb"
```

Window features and alert rules are imported from `backend/app/modules/detection/`, the code the
backend uses live.

The dataset is MetroPT-3 (Davari et al., 2021, UCI, CC BY 4.0). It is downloaded, never committed.
The two exceptions are excerpts of one afternoon, 15 July 2020: averages for the sign-in page
(`web/src/app/login/leak-excerpt.json`) and 2,772 unchanged rows for the demonstration
(`backend/demo/leak-2020-07-15.csv`, credited in `backend/app/demo.py`).
