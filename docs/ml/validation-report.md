# M3 validation report: detectors fitted on February, thresholds from March

Step 3.2, 2026-12-27. Produced by `experiments/train_detectors.py` at commit `2234aaf`, run in the
experiments container (see `experiments/README.md`). Only February and March were read. The test
period (April to August) has not been examined. Protocol: `evaluation-protocol.md`, including its
change of 2026-12-27.

## Model files
`backend/models/detectors-v1/`:
- `isolation_forest.json`: the 100 trees as plain numbers (294 KB).
- `metadata.json`: features, imputation medians, rule limits, both thresholds, data checksum,
  training commit, and every March alert.

The backend scores the forest with `app/modules/detection/forest.py`, standard library only. On
all 14,723 February and March windows its scores differ from scikit-learn 1.10.0's by at most
3.9e-16 (floating-point rounding).

## Data
| | Observed 5-minute windows |
|---|---|
| February (training) | 7,099 |
| March (validation) | 7,624 |
| March outside the suspicious periods (13 to 26 March) | 3,591, or 12.47 observed days |

In 32 February windows the idle pressure slope could not be measured (under 5 minutes of
continuous idle time in the past hour); the February median is used there.

## Features (21 per window)
- Means, maxima or minima of TP2, TP3, H1, DV pressure, reservoir pressure, motor current and
  oil temperature in the window.
- Share of rows with each digital signal on: COMP, DV_eletric, Towers, MPG, LPS, Pressure_switch.
- From the past hour: share of rows loaded, load starts per hour, and the reservoir pressure drop
  rate while the motor is off. An air leak should make the last one steeper and the first two
  higher.

Left out:
- `Oil_level`: its meaning is unconfirmed.
- `Caudal_impulses`: it is 1 in every February row, so neither detector can learn a normal range
  for it. It is 0 from 1 to 10 March, which is one reason those days are marked suspicious.

## Detectors
- **Rule baseline:** for each feature, the envelope is the 0.5th to 99.5th percentile of February
  windows. The score is the distance of the most extreme feature outside its envelope, in envelope
  widths. For features that are shares (0 to 1) the width is at least 0.1, so one stray row does
  not dominate.
- **Isolation Forest:** 100 trees, `random_state=0`, other settings scikit-learn's defaults,
  fitted on February windows.

## Thresholds
The budget was 1 alert in the 12.47 observed days outside the suspicious periods. Both detectors
end up with exactly one alert there.

| | Rule baseline | Isolation Forest |
|---|---|---|
| Threshold | 4.0571 | 0.7170 |
| March alerts outside suspicious periods | 1 (0.08 per observed day) | 1 (0.08 per observed day) |
| March alerts overlapping suspicious periods | 11 | 8 |
| February alerts at the same threshold (fitted data, optimistic) | 0 | 0 |

![March window scores](figures/validation-scores.png)

## March alerts
Times are window starts (UTC assumed); "outside envelope" lists the features furthest outside
their February envelope at the alert's most extreme window, in envelope widths.

**Outside the suspicious periods (counted in the budget):** both detectors raise one alert on
26 March at about 04:30, lasting 25 to 30 minutes. The rule baseline points to
`load_fraction_1h` (5.5 widths outside); so does Isolation Forest's most extreme window. It stays
**unconfirmed**: nothing documents a problem then.

**Overlapping the suspicious periods (not counted):**

| When | Rule baseline | Isolation Forest | Furthest outside envelope |
|---|---|---|---|
| 6 March, about 22:00 | 65 min | 80 min | load share in past hour |
| 7 March, 18:00 | 15 min | none | load share, low reservoir pressure |
| 11 March, morning | 40 min | 50 min | load share |
| 11 March, 18:30 | 65 min | 60 min | load starts per hour (11.6 widths) |
| 11 March, 22:40 | 15 min | none | LPS on, low reservoir pressure |
| 12 March, from about 01:00 | 685 min | 655 min | LPS on, load share, reservoir minimum 3.4 widths low |
| 12 March, afternoon | two alerts, 20 and 15 min | one alert, 15 min | LPS on, low reservoir pressure |
| 27 March, from about 07:45 | 245 min | 235 min | load share, Towers, MPG |
| 28 March, morning | 50 min | 125 min | load share, Towers, MPG |
| 28 March 23:05 to 29 March 19:50 | 1,245 min | 1,245 min | LPS on, load share, low reservoir pressure |

Both detectors flag the longest unusual stretches: the night and morning of 12 March, and the
continuous loading of 29 March. They do so although nothing about those periods was given to
them. The low-pressure switch (`LPS`) being on and reservoir pressure far below February's range
are recorded in the data, not inferred. Whether these were faults, maintenance or operating
changes is unknown; they are never called failures.

The figure shows one difference between the detectors: Isolation Forest scores the whole of 1 to
12 March higher than mid-March, while the rule baseline only reacts to the sharpest moments.

## Limits
- The suspicious periods were chosen by looking at daily summaries, not by a rule fixed
  beforehand (protocol, Changes).
- The threshold rests on one alert budget over 12.47 days; a few more or fewer alerts on test
  are within normal variation.
- February is a single winter month; March already shows warmer oil and more loading on some
  days, so later months may differ more.
- Nothing here says how the detectors do on the four reported failures. That is the one-time test
  in step 3.3.
