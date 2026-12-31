# Dataset exploration plan: MetroPT-3

## Source facts (UCI page, checked 2026-12-25)
- https://archive.ics.uci.edu/dataset/791/metropt+3+dataset
- License CC BY 4.0. DOI 10.24432/C5VW3R.
- Citation: Davari, N., Veloso, B., Ribeiro, R., & Gama, J. (2021). MetroPT-3 Dataset. UCI Machine Learning Repository.
- 1,516,948 instances, 15 features (7 analogue, 8 digital), February to August 2020.
- Unlabeled. The company's failure reports are listed separately.
- Zip about 208 MB.
- The page suggests training on the first month and testing on the rest.

## Reported failures (all "Air leak", "High stress")
| # | Start | End | Maintenance note on page |
|---|---|---|---|
| 1 | 2020-04-18 00:00 | 2020-04-18 23:59 | none |
| 2 | 2020-05-29 23:30 | 2020-05-30 06:00 | "30Apr at 12:00" (earlier than the failure) |
| 3 | 2020-06-05 10:00 | 2020-06-07 14:30 | 8 Jun 16:00 |
| 4 | 2020-07-15 14:30 | 2020-07-15 19:00 | 16 Jul 00:00 |

The page numbers both of the first two rows "#1".

## Access log for test months
- 2026-12-26 (step 2.1): structure of April to September seen (row counts, gaps with dates,
  missing values, digital value sets). Sensor values of those months not examined.
- 2026-12-26 (step 3.1): timestamps of all months checked with `experiments/check_timestamps.py`
  (steps, duplicates, daylight saving, rows per window, row counts in and before each failure
  window). Only the index and timestamp columns were read.
- 2026-12-27 (step 3.3): **test period opened.** The one-time evaluation
  (`experiments/evaluate_test.py`) ran on April to August at commit `71b1008` with the frozen
  detectors-v1; results in `docs/ml/evaluation-results.json`. From here on, test-period sensor
  values may be examined for the report; no detector, threshold or rule may change because of
  them (evaluation protocol, section 9).
- 2026-12-28 (step 3.7): the replayer's stop before April was lifted and the whole dataset was
  replayed into the development system (run `da5640d2`, 1,516,948 readings). Purpose: check that
  the running worker reproduces the frozen test alerts. Alerts raised between 2020-04-01 and
  2020-09-01 matched `docs/ml/evaluation-results.json` exactly: 32 of 32 for the rule baseline
  and 24 of 24 for Isolation Forest (start, raise time, end, peak). Nothing was tuned.
- 2026-12-30 (M5 step 5.7): the ten investigation test cases (`backend/investigations/cases.json`,
  eight April to July alerts) scored once at commit `e123f6c`, with prompt v3 and `llama3.2:3b`
  already committed, by `scripts/evaluate_investigations.py --split test --final`. It collects
  readings, scores and earlier alerts around those alerts. A check just before only confirmed that
  each case's alert exists. No detector, threshold, prompt, model
  or check may change because of the results.
- 2026-12-30 (M8): `experiments/export_login_excerpt.py` averaged 15 July 2020, 13:20 to 19:40 (the
  fourth reported leak) into `web/src/app/login/leak-excerpt.json`, which the sign-in page
  replays. For display only; nothing was chosen or tuned with it.
- 2026-12-30 (M8): `experiments/export_demo_excerpt.py` copied the rows of 15 July 2020, 12:20 to
  20:00 (2,772 readings, the same leak) unchanged into `backend/demo/leak-2020-07-15.csv`, which
  `app.cli demo` replays. For display only; its alerts are the evaluated ones, and nothing was
  chosen or tuned with it.
- 2026-12-31 (M8): alerts of 8, 15 and 17 July and 17 August 2020 and their readings viewed to design
  the alert and investigation pages. For display only: no detector, threshold, prompt or evidence for the language
  model changed. The ten-minute limit for `silence_before` was chosen on February and March.
- 2026-12-31 (M9): `experiments/story.ipynb` compares the window features of 15 July 2020, 14:30 to
  19:00 (the fourth reported leak) with February's, and draws the frozen test results. For display
  only: nothing on the test period was scored, chosen or tuned.
- 2026-12-31 (M9): 1 to 15 July 2020 replayed into a separate throwaway copy of the app for the README
  pictures and the demo video. For display only: nothing was chosen or tuned with it.
- 2026-12-31 (M9): the same days replayed into another separate copy, whose rows fill the public
  demonstration (ADR-0016). For display only: nothing was chosen or tuned with it.

## Questions to answer
Questions 1 to 4 are answered in `exploration-report.md`. Questions 5 and 6 wait for M3.
1. Real sampling interval. The page says both 1 Hz and 0.1 Hz.
2. Gaps: how long, how often, near failures?
3. CSV headers, units, types; duplicated or out-of-order timestamps.
4. Operating modes (off, offloaded, loaded, start) visible from motor current?
5. Do sensors change before each reported failure?
6. Does anything suggest unreported faults or maintenance periods?

## Evaluation protocol (fixed before looking at test results)
Fixed in `docs/ml/evaluation-protocol.md` (step 3.1): February training, March validation,
April to August test, 5-minute windows, alert and matching rules, chance baseline, and the
one-time test rule.

## Limits to state publicly
- Four events cannot support statistical claims or supervised failure prediction.
- One compressor on one train; no claim of transfer to other equipment.
- Unreported faults would be counted as false alarms.
- Looking at failure windows during exploration biases design choices. Explore February and March
  in detail first and record when test windows were opened.
