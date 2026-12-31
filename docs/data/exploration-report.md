# MetroPT-3 exploration report (data quality)

Step 2.1, 2026-12-26. Produced by `experiments/explore_metropt3.py`, which reads the CSV in chunks
of 200,000 rows. Download: `experiments/download_metropt3.py`.

## Source and attribution
Davari, N., Veloso, B., Ribeiro, R., & Gama, J. (2021). *MetroPT-3 Dataset*. UCI Machine Learning
Repository. https://doi.org/10.24432/C5VW3R. License: CC BY 4.0. The data is not stored in this
repository, except a few averaged hours for the sign-in page (M8,
`experiments/export_login_excerpt.py`); the download script fetches it into the git-ignored `data/raw/`.

| File | Size | SHA-256 of the zip |
|---|---|---|
| `metropt3.zip` (UCI) | 218,381,995 bytes | `aab991a970e58210de853bb8078ce0e63abb4d9412fdc5c79792dae3d8e1721a` |
| `MetroPT3(AirCompressor).csv` (inside) | 218,300,507 bytes | |
| `Data Description_Metro.pdf` (inside) | 81,208 bytes | |

## What was looked at
- **February and March** (training and validation months): sensor values in detail.
- **April to September** (test months): structure only, namely row counts, gaps, timestamp
  order, missing and non-finite values, and the set of digital values. The longest gaps are
  listed with dates. Sensor values and their behaviour around the reported failures were **not**
  examined. That happens in M3 after the evaluation protocol is fixed.

## Answers

### 1. Sampling interval: about 10 seconds
The device logged at 1 Hz (15,169,480 points, as the data description says), but the CSV holds
every tenth point: its unnamed first column counts 0, 10, 20 and so on for every row. So the CSV
has **1,516,948 rows, about one every 10 seconds**. This explains why the UCI page mentions both
1 Hz and 0.1 Hz.

| Step between rows | Rows |
|---|---|
| 10 s | 1,337,521 |
| 9 s | 128,277 |
| 12 s | 38,321 |
| 13 s | 7,988 |
| 11 s | 4,471 |
| other (up to 22 s, plus gaps) | the rest |

### 2. Gaps: frequent, sometimes a day or more
- 331 gaps longer than 60 seconds, **37.9 days in total** out of 213 days covered.
- 160 of them are an hour or longer. The longest: 2020-04-25 01:10 to 2020-04-27 01:12 (2 days).
- Gap hours per month: February 108, March 106, April 179, May 139, June 110, July 129,
  August 138.
- Many gaps last whole nights or days, which fits a train that is parked and switched off.

![Coverage per day](figures/coverage-per-day.png)

Days slightly above 100% have more 9-second steps than usual.

**Consequences.** Charts must break lines at gaps instead of drawing across them. Detection must
not read a gap as a failure, and evaluation must treat time without data as unobserved, not as
time without alarms.

### 3. Columns, units, types; duplicates and order
- Header: `,timestamp,TP2,TP3,H1,DV_pressure,Reservoirs,Oil_temperature,Motor_current,COMP,DV_eletric,Towers,MPG,LPS,Pressure_switch,Oil_level,Caudal_impulses`
  (first column unnamed; `DV_eletric` is spelled this way in the file).
- Timestamps have the format `2020-02-01 00:00:00` with no time zone. Range: 2020-02-01 00:00:00
  to **2020-09-01 03:59:50**, so the data runs four hours into September.
- Units from the data description: pressures in bar, oil temperature in °C, motor current in A.
- The 8 digital signals are stored as `0.0` or `1.0`, and only those two values occur.
- No missing values, no non-finite values, no duplicate timestamps, no step backwards in time.

February and March, analog sensors:

| Sensor | Unit | Min | 1% | Median | 99% | Max |
|---|---|---|---|---|---|---|
| TP2 | bar | -0.032 | -0.022 | -0.012 | 10.276 | 10.652 |
| TP3 | bar | 0.730 | 8.068 | 8.984 | 10.112 | 10.302 |
| H1 | bar | -0.034 | -0.024 | 8.834 | 10.086 | 10.272 |
| DV_pressure | bar | -0.032 | -0.028 | -0.022 | 0.732 | 6.530 |
| Reservoirs | bar | 0.712 | 8.072 | 8.984 | 10.110 | 10.300 |
| Oil_temperature | °C | 15.4 | 47.1 | 58.1 | 76.5 | 83.1 |
| Motor_current | A | 0.020 | 0.032 | 0.042 | 6.178 | 9.295 |

Small negative pressures (about -0.03 bar) are sensor offset around zero and are valid readings.

### 4. Operating modes: visible from motor current, but not at the values in the description
The data description gives about 0 A off, 4 A offloaded, 7 A loaded and 9 A starting. The data
shows three clusters instead:

![Motor current histogram](figures/motor-current-histogram.png)

| Band (February and March) | Share of rows | `DV_eletric` = 1 (load signal) | `COMP` = 1 (no air intake) |
|---|---|---|---|
| under 1 A: off | 62.8% | 0.0% | 100.0% |
| 1 to 4.5 A: offloaded (cluster near 3.8 A) | 25.3% | 0.1% | 99.9% |
| 4.5 to 7 A: loaded | 11.9% | 99.5% | 0.7% |
| over 7 A | under 0.1% | | |

Median current is 5.91 A when `DV_eletric` is 1 and 0.04 A when it is 0. The load band agrees
with the load signal in 99.5% of rows, so the bands are usable. Starting peaks (about 9 A) last
only seconds and are mostly lost in the 10-second sampling.

A typical cycle: reservoir pressure falls slowly to about 8.2 bar, the compressor loads for about
two minutes until about 10 bar, runs offloaded for a few minutes, then stops. Oil temperature
follows each cycle.

![Three hours on 2020-02-10](figures/sample-three-hours.png)

**Oil level signal (found while building the machine page, 2026-12-26).** The data description
says `Oil_level` is active when the oil is below expected values, yet it is `1.0` in 99.79% of the
445,298 February and March rows. Either the signal is inverted or its meaning differs; it is not
confirmed. The UI therefore shows the raw state without claiming low oil, and detection in M3
must not treat it as a low-oil alarm without further evidence. In the same rows `LPS` is active in
0.12% and `COMP` in 88.17%.

### 5 and 6. Sensor changes before failures; unreported faults
Not examined in this step, on purpose (see "What was looked at").

## Decisions for M2
- **Event contract:** the column mapping is fixed in `docs/architecture/event-contract.md`;
  digital signals become booleans.
- **Time:** timestamps are treated as UTC, an assumption the UI states.
- **Replay:** one event per CSV row, about every 10 seconds of dataset time.
- **Charts:** downsample to time buckets and leave gaps longer than 60 seconds unconnected.
- **Validation:** reject non-finite numbers and unknown fields. Ranges are not enforced at ingest,
  because unusual values are exactly what detection must see.

## Limits to state publicly
- One compressor on one train, February to August 2020, about 10-second resolution.
- About 18% of the period has no data.
- Four reported failures, all air leaks; too few for statistical claims.
- The data description's current levels do not match the data, so mode thresholds come from the
  data itself.
- The meaning of the oil level signal is unconfirmed (see section 4).
