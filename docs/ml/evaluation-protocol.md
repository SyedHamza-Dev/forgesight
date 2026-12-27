# M3 evaluation protocol: anomaly detection on MetroPT-3

Step 3.1, written 2026-12-26 **before** any sensor value from April to August was examined. The
commit that adds this file fixes the protocol. Later changes are listed under "Changes" at the end,
with date and reason, and a change made after the test run never alters the primary results.

## 1. Question
Can a detector trained on normal operation flag the documented air-leak failures, early enough to
matter, without flooding users with alerts? Two detectors are compared under identical rules: a
rule baseline and Isolation Forest.

## 2. Data and clock (verified 2026-12-26)
`experiments/check_timestamps.py` reads only the index and timestamp columns:

| Check | Result |
|---|---|
| Rows, range | 1,516,948, 2020-02-01 00:00:00 to 2020-09-01 03:59:50 |
| Duplicate timestamps, backward steps | 0, 0 |
| Steps of 9 to 11 s | 96.92% |
| Steps of 12 to 60 s (irregular, not a gap) | 46,345 |
| Steps over 60 s (gaps) | 331 |
| Unnamed first column | always +10 per row, also across gaps; an export row number, so it cannot reveal missing rows |
| Time zone in file | none (naive timestamps) |
| Daylight saving | data is continuous through 2020-03-29 01:00 UTC (Portugal's change), largest step 10 s, no one-hour jump anywhere: the clock does not shift during the year |

Decisions:
- Timestamps are treated as UTC (one fixed offset; Portugal's winter time equals UTC).
- The failure times on the UCI page are assumed to use the same clock as the CSV. If they were
  local summer time they would be one hour later in UTC; the 24-hour early-warning window
  (section 6) makes this difference small, and the report states the assumption.

## 3. Splits
| Part | Period (UTC, end excluded) | Use |
|---|---|---|
| Training | 2020-02-01 00:00 to 2020-03-01 00:00 | fit the rule limits and Isolation Forest |
| Validation | 2020-03-01 00:00 to 2020-04-01 00:00 | choose thresholds (section 5) |
| Test | 2020-04-01 00:00 to 2020-09-01 00:00 | the single evaluation (section 9) |

- Splits are by time. No random row or window split: neighbouring rows are near-duplicates and
  would leak.
- No failure is reported in February or March. Unreported faults there cannot be ruled out; if
  they exist, they make the detectors less sensitive, never more optimistic on test.
- The four hours of 2020-09-01 are left out to keep month boundaries; no failure is reported there.

## 4. Windows
- Data is scored in **5-minute windows** aligned to the clock (00:00, 00:05, ...). A full window
  holds about 30 rows.
- A window is **observed** if it has at least 15 rows (half). Otherwise it is **unobserved**: it is
  neither normal nor abnormal, and time without data never counts as time without alerts.
  Of all windows that have any data, 99.47% reach 15 rows.
- Features are computed per observed window from that window's rows only (plus, if needed, a
  fixed number of preceding observed windows). The exact feature list is chosen in step 3.2 from
  February and March only and frozen in the configuration before the test run.

## 5. Detectors and thresholds
- **Rule baseline:** per-feature limits learned from February; the window score is how far the
  most extreme feature lies outside its limits.
- **Isolation Forest:** fitted on February windows with a fixed `random_state`; the window score is
  the model's anomaly score (higher means more unusual).
- Both produce one score per observed window, and the same alert rules (section 6) turn scores
  into alerts.
- *Changed 2026-12-27: suspicious March periods are left out of the budget (see Changes).*
- **Alert budget:** at most one alert per 7 observed days in March, where observed days = observed
  March windows × 5 minutes / 1 day, rounded down.
- **Threshold choice, per detector:** candidate thresholds are 1,000 evenly spaced quantiles of the
  March window scores, from the 90th percentile to the maximum. The chosen threshold is the lowest
  candidate *t* such that every candidate at or above *t* stays within the budget. (Alert count is
  not monotonic in the threshold, because a lower threshold can merge two alerts; this rule
  avoids picking a lucky dip.)
- February scores are reported for reference only; they are optimistic because the detectors were
  fitted on them.

## 6. Alert rules
- An alert is **raised** when 3 consecutive observed windows score at or above the threshold.
  Consecutive means adjacent in time with no unobserved window between them.
- **Raise time** = end of the third window: the moment the system could first show the alert.
- **Alert start** = start of the first of those windows; it is used for duration only.
- An alert **clears** after 6 consecutive observed windows below the threshold (30 minutes), or
  when data is missing for 30 minutes or more. **Alert end** = end of its last window at or above
  the threshold.
- After an alert clears, the next qualifying run raises a new alert.
- These detector rules decide when an alert exists. The human lifecycle in the product
  (acknowledge, resolve) is separate and does not affect evaluation.

## 7. Matching alerts to documented failures
For failure *i* with start *s* and end *e* (UCI page):

- **Association window** = [*s* − 24 h, *e*].
- **Early-warning window** = [*s* − 24 h, *s*).
- An alert is **associated** with failure *i* if its active period (start to end) overlaps the
  association window.
- **Event detected:** at least one alert is associated with the failure.
- **Early warning:** at least one associated alert has its raise time inside the early-warning
  window. An alert raised at or after *s* can count as a detection, never as an early warning. An
  alert raised before *s* − 24 h can still be associated through overlap, but it is not an early
  warning.
- **Lead time** = *s* − raise time of the earliest alert that gives an early warning; reported per
  failure and never averaged across so few events.
- **Between failure end and recorded maintenance:** for failures 3 and 4 the page lists a
  maintenance time after *e* (8 June 16:00, 16 July 00:00). Alerts raised after *e* and before that
  time are listed separately. They are neither detections nor counted in the unconfirmed alert
  rate. The maintenance note of failure 2 (30 April) precedes its failure and is ignored.
- Every failure has observed windows in its association window (counts only: 72% to 100% of the
  24 hours before each start). The report gives the observed share per failure; a failure with no
  observed window would be listed as "not observable", not as a miss.

## 8. Classifying test alerts
Each test alert gets exactly one class:

| Class | Meaning | How assigned |
|---|---|---|
| **True positive** | associated with a documented failure (section 7) | automatically |
| **Unconfirmed** | not associated with any documented failure | automatically; the default |
| **Confirmed false positive** | an unconfirmed alert that review found to be normal behaviour | only by the review below |

An alert without a matching failure is **not** automatically a false positive: the failure list
may be incomplete. Review rules, fixed now:
- Review happens **after** all metrics in section 10 are computed and saved. It cannot change
  detectors, thresholds or the detection and early-warning results.
- For each unconfirmed alert, the reviewer (the project owner) looks at the readings in and around
  the alert and writes down one reason.
- An alert becomes a **confirmed false positive** only if the reason names a normal operating
  situation that also occurs in February or March without trouble, for example the first cycle
  after a long gap, or values inside the February–March 1st to 99th percentile range with a normal
  load cycle. The comparable February or March period is cited.
- Everything else stays **unconfirmed**, with the reason recorded (for example "pressure drops
  faster than usual, cause unknown"). Possible unreported faults are noted as such, never claimed.

## 9. One-time test evaluation
- Before the test run, the configuration is frozen in the repository: features, window and alert
  rules, detector settings, seeds, the two thresholds, and the model artifact's SHA-256. The
  evaluation script records the git commit and **refuses to run on uncommitted changes**.
- The test period is evaluated **once** with that frozen configuration. The run is logged in
  `docs/data/dataset-exploration-plan.md` with its date and commit.
- After the test results are seen, **no tuning**: no change to features, model, thresholds, alert
  rules or matching windows.
- If a bug in the *evaluation code* (not the detectors) is found afterwards, it may be fixed. The
  report then shows the original and corrected numbers side by side with the reason.
- Any detector changed after the test run is a new version. Its test numbers are labelled
  "post-hoc, test period already seen" and never replace the primary results.
- **Reproducibility run, required:** a fresh clone at the frozen commit downloads the data
  (checksum verified), runs the pipeline, and must reproduce the report's numbers. Counts and
  times must match exactly. This rerun uses the frozen configuration and is not a second
  evaluation.

## 10. Reported results (test period, per detector)
- Per failure: detected or not, early warning or not, lead time, associated alerts, and observed
  share of the association window.
- **Event detection rate** and **early-warning rate**, reported separately as counts out of 4
  (for example "3 of 4"), not as percentages with decimals.
- Alert counts per class (section 8), and the alert rate per observed day for unconfirmed alerts
  and for confirmed false positives separately.
- Alert durations: median and maximum.
- The validation (March) alert count and rate behind each threshold.
- Chance baseline (section 11) next to the detection and early-warning counts.

## 11. Random chance baseline
Question: how many failures would alerts placed at random detect, given the same number and shape
of alerts?

For each detector separately:
1. Take its actual test alerts: their number *N* and, for each, its length in observed windows.
2. Lay the test period out as its sequence of observed windows, keeping each window's real time.
3. Place the *N* alerts at uniformly random positions in that sequence, keeping each length, with
   no overlap and at least 6 observed windows between alerts (the clearing rule). Placement is by
   rejection sampling: draw all *N* positions, and redraw the whole set if any rule is broken.
4. Within each placed alert, the raise time is the end of its third window, as in section 6.
5. Apply section 7 unchanged and count detected failures and early warnings.
6. Repeat **10,000 times** with `numpy.random.default_rng(seed=20200401)`.

Reported: the mean and the distribution of detected failures and early warnings under chance, and
the share of simulations that reach at least the detector's counts. With four events this share
is descriptive context, not a significance test.

## 12. Limits stated with the results
- Four reported failures, all air leaks: no statistical claim, no supervised failure prediction.
- One compressor on one train; no claim of transfer to other equipment.
- The failure list may be incomplete; unconfirmed alerts may be unreported faults or normal
  operation.
- About 18% of the period has no data.
- The meaning of the oil level signal is unconfirmed (exploration report, section 4); it is not
  used as a low-oil indicator.

## Changes

### 2026-12-27: suspicious March periods left out of the alert budget (before the test run)
**Found.** The first training run (step 3.2) showed that March is not a normal month. Daily
summaries of February and March (`experiments/compare_feb_march.py`,
`docs/ml/figures/feb-march-daily.png`):
- 1 to 12 March: `Caudal_impulses` is 0 in every row from 1 to 10 March and in most of 11 March
  (always 1 in February); from 1 to 11 March the compressor loads about 3.5 times per hour of data
  instead of about 2, and oil runs about 65 °C instead of about 56 °C. On 12 March it is loaded
  58% of the time; from 13 March values return to February levels.
- 27 to 31 March: the loaded share rises from 13% (26 March) to 28% and 38%; on 29 March the
  compressor is loaded in every row of 20 hours of data, with no load start and oil at 77 °C
  on average.
- 13 to 26 March look like February.

No failure is reported in March. With the original rule, the budget would force thresholds
above these periods, and the detectors would learn to ignore the kind of change they are meant
to find.

**Changed.**
- **Suspicious validation periods:** 2020-03-01 00:00 to 2020-03-13 00:00, and 2020-03-27 00:00
  to 2020-04-01 00:00. They were picked by looking at the daily summaries above, which is stated
  wherever they are used. They are never called failures.
- **Section 5, budget and threshold:** the budget counts only March alerts whose active period
  does not overlap a suspicious period. Observed days, and the candidate thresholds (quantiles
  90% to 100%), come from the windows of 13 to 26 March only. Alerts are still found on the
  whole of March, in one sequence.
- Alerts that overlap a suspicious period are reported separately for each detector: whether
  it flags those periods is a check on the detector, not part of the budget.
- Training stays February only.

The test period had not been examined when this change was made.

### 2026-12-27: chance baseline sampled directly (before the test run)
Section 11, step 3, describes rejection sampling. Its acceptance rate falls quickly as the number
of alerts grows (with 200 alerts, practically never), so the evaluation would stall. The script
instead draws a random order of the alerts and splits the free observed windows into gaps by a
uniformly random composition, keeping the minimum spacing. Every valid placement is equally
likely, which is exactly the distribution rejection sampling produces. Everything else in
section 11 (lengths, spacing, raise time, matching, 10,000 simulations, seed 20200401) is
unchanged; each detector starts from a fresh generator with that seed.
