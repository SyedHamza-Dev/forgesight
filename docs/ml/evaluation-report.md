# M3 evaluation report: anomaly detection on the test period

Step 3.3, 2026-12-27. Protocol: `evaluation-protocol.md` (with its changes of 2026-12-27, all made
before the test run). Detectors and thresholds: `validation-report.md`. Machine-readable results:
`evaluation-results.json`.

## How the numbers were produced
- The test period (2020-04-01 to 2020-09-01) was evaluated **once**, by
  `experiments/evaluate_test.py` at commit `71b1008`, with the frozen model `detectors-v1`.
  Nothing about the detectors, thresholds or alert rules was changed afterwards.
- **Reproduced from a clean clone:** a fresh clone at `99e33aa` downloaded the dataset (SHA-256
  verified), rebuilt the container and ran `evaluate_test.py --reproduce`, which recomputed every
  number and found it identical to `evaluation-results.json`.
- Review material (figures, tables below) comes from `experiments/review_alerts.py`, which reads
  the frozen results and changes nothing in them.

## Results

| | Rule baseline | Isolation Forest |
|---|---|---|
| Reported failures detected | **4 of 4** | **4 of 4** |
| Early warnings (alert raised in the 24 h before a failure starts) | **0 of 4** | **0 of 4** |
| Chance of detecting 4 of 4 with randomly placed alerts | 2.0% of simulations | 0.9% of simulations |
| Alerts in total | 32 | 24 |
| linked to a reported failure | 6 | 6 |
| after a failure, before its recorded maintenance | 2 | 1 |
| unconfirmed | 24 (0.19 per observed day) | 17 (0.14 per observed day) |
| Confirmed false positives (review, section "Review") | 0 | 0 |
| Alert duration, median and maximum | 48 min, 62 h | 60 min, 62 h |

The test period holds 35,771 observed 5-minute windows, or 124.2 observed days.

![Test scores](figures/test-scores.png)

### Per failure
Every linked alert was raised **after** the reported start, within two hours:

| Failure (UCI page) | Observed share of the 24 h before | Rule baseline: first alert raised | Isolation Forest: first alert raised |
|---|---|---|---|
| 1: 18 April, whole day | 83% | 1.2 h after the start | 0.7 h after |
| 2: 29 May 23:30 to 30 May 06:00 | 86% | 0.7 h after | at the start (23:30) |
| 3: 5 June 10:00 to 7 June 14:30 | 100% | 0.7 h after | 0.1 h after |
| 4: 15 July 14:30 to 19:00 | 71% | at the start (14:30) | 1.9 h after |

The alerts also end close to the reported ends; for failure 2, for example, the rule baseline
alert runs from 23:55 to 06:15. One possible reason is that the reported times were themselves
read from this data; the UCI page does not say how they were set.

**What this means:** both detectors recognise the documented air leaks while they happen, far
more reliably than chance, but neither gives warning before a leak is reported.

### Chance baseline
For each detector, its own alerts (same number, same lengths) were placed at random among the
observed test windows, 10,000 times with seed 20200401, and matched to the failures with the same
rules (protocol, section 11).

| | Rule baseline | Isolation Forest |
|---|---|---|
| Detected failures under chance, mean | 1.66 | 1.33 |
| Simulations detecting 0 / 1 / 2 / 3 / 4 failures | 979 / 3,427 / 3,834 / 1,561 / 199 | 1,794 / 4,182 / 3,079 / 856 / 89 |
| Share reaching the detector's 4 of 4 | 2.0% | 0.9% |
| Early warnings under chance, mean | 0.81 | 0.60 |

With four events this is descriptive context, not a significance test. Random alerts give more
early warnings than the detectors (0.81 and 0.60 on average against 0): the detectors stay quiet
before failures rather than firing at random.

## Before the failures (exploration question 5)
Operation in 6-hour blocks before each failure (`review_alerts.py`); February for reference:
loaded 6% of the time, about 1.9 load starts per hour, oil about 56 °C.

| Failure | 24 h before the start | During |
|---|---|---|
| 1 | Readings **frozen** (every analog value repeated) from 17 April 09:20 to the start: the last 12 hours cannot be observed | loaded 99%, no load start, tank about 8.8 bar |
| 2 | Steady: loaded 13 to 16%, 2.5 to 3.1 load starts per hour, oil about 65 °C, no trend | loaded 99%, tank about 8.4 bar |
| 3 | Steady: loaded 10 to 15%, 2.6 to 3.1 load starts per hour, no trend | loaded 100% for 48 hours, tank about 8.1 bar |
| 4 | **Rising** over 18 hours: loaded 28% then 38% then 50%, 5.7 to 7.1 load starts per hour, oil 70 then 73 then 75 °C | loaded 97%, oil 84 °C, tank down to 6.4 bar, LPS on |

During each failure the compressor ran almost without stopping while the tank stayed near 8 bar:
the pattern of an air leak that the compressor cannot keep up with.

Only failure 4 shows a build-up beforehand in these summaries. The detectors' scores stayed below
the alert rule until the start: both thresholds were set so that March produced one alert in 12.5
days, and the build-up did not cross them. Failures 2 and 3 show no change at this resolution;
failure 1 cannot be judged because the data was frozen.

![Failure 4 and the 24 hours before](figures/failure-4.png)

Figures for all four: `figures/failure-1.png` to `figures/failure-4.png`.

## Review of unconfirmed alerts (protocol, section 8)
Overlapping unconfirmed alerts of the two detectors were merged into **29 episodes**. The review
was done by the project owner with the readings around each episode. Every episode stays
**unconfirmed**: none met the rule for a confirmed false positive (a normal situation that also
occurs in the clean February and March periods). Recorded reasons, grouped:

| Group | Episodes | Flagged by | What the readings show |
|---|---|---|---|
| Frozen readings | 3 (20 April, 22 to 25 June, 22 July) | rule baseline 3, Isolation Forest 2 | every analog value repeated for 6 to 62 hours: a logging problem, not compressor behaviour |
| Start-up from a nearly empty tank after a stop | 7 (1 May, 10 May, 6 and 7 July, 3, 5 and 17 August) | rule baseline 7, Isolation Forest 1 | data resumes after 4 to 24 hours with the tank at 0.8 to 3.7 bar and cold oil; the tank refills, then normal cycles follow. Kept unconfirmed because the refill is slower than in March (see below) |
| Load signal on, motor off, pressure falling | 6 | rule baseline 5, Isolation Forest 2 | motor current near 0 A while `DV_eletric` is 1, tank falling with LPS on; looks like the train being switched off while logging continued |
| Continuous loading for 11 to 22 hours | 3 (12 April, 13 May, 19 to 20 May) | both, all 3 | the compressor runs without a stop for hours with the tank at 7.5 to 9.4 bar, the same pattern as during the reported failures; possible unreported leaks, not confirmed |
| Continuous loading for 15 to 75 minutes | 7 | rule baseline 3, Isolation Forest 7 | a single long loading run, oil often above February–March's range (up to about 80 °C, May and June) |
| Sharp pressure drop while running | 3 | rule baseline 3, Isolation Forest 2 | the tank falls to 1 to 6 bar with LPS on while the compressor loads, then recovers (for example 8 July) |

![Start-up from a nearly empty tank, 1 May](figures/review-start-up.png)

![Frozen readings, 22 to 25 June](figures/review-frozen-values.png)

### Refill speed (why the start-ups stay unconfirmed)
For every return of data after a gap with the tank below 6 bar, the time to refill from 4 to
8 bar:
- Clean February and March periods: 6 start-ups (all in March), 2.1 to 3.8 minutes, median motor
  current while loading 5.3 to 5.6 A; the two starting below 4 bar took 3.5 and 3.8 minutes.
- Test period: 62 start-ups, flagged or not. Starting below 4 bar, April's took 3.5 to 4.8 minutes,
  July's and August's 3.6 to 5.1 minutes, with a median current of about 5.1 to 5.3 A.
- The seven flagged start-ups began from the emptiest tanks (0.8 to 3.7 bar) and took 4.1 to
  5.1 minutes.

Refilling slowed during the summer. The cause is not known: warmer intake air, wear, or a small
leak would all do this. So these start-ups are not shown to be normal behaviour.

On 8 June, between failure 3 and its recorded maintenance, a refill took 47 minutes; the alerts
then are listed as "after failure, before maintenance".

## Other findings (exploration question 6)
- **Frozen readings:** 8 stretches of 30 minutes or more in the test period (about 170 hours in
  total, the longest 62 hours) in which every analog value repeats; none in February or March.
  The detectors flagged three of them (20 April, 22 to 25 June, 22 July) and not the other five,
  including the 15 hours before failure 1. A frozen-data check belongs in data quality, separate
  from anomaly detection.
- **Possible unreported faults:** the long continuous-loading episodes (12 April, 13 May, 19 to
  20 May, and in validation 12 and 29 March) look like the reported failures. Nothing confirms
  them.

## Ideas for a next version (not evaluated)
These came from looking at the test period, so any gain they show on it would be leakage. They
need data the detectors have not seen.
- **Refill time** (time from 8 to 10 bar, or 4 to 8 bar after a stop), suggested by the project
  owner during the review: a leak should lengthen it.
- **Slow trends** over 12 to 24 hours (loaded share, load starts, oil temperature), which rose
  before failure 4.
- A **frozen-data rule** reported as a data-quality issue, not an anomaly.
- Training on more than one month, so that seasons and start-ups from an empty tank are part of
  normal.

## Limits
- Four reported failures, all air leaks: no statistical claim.
- The reported failure times may have been derived from the same data, which would explain the
  close match and makes early warning harder to show.
- One compressor on one train; no claim of transfer to other equipment.
- Unconfirmed alerts may be unreported faults, data problems or normal operation.
- About 18% of the period has no data, and about 170 test hours are frozen readings.
