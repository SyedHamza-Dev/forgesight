# Telemetry event contract (schema_version 1)

Column names and units were verified against the downloaded CSV on 2026-12-26
(`docs/data/exploration-report.md`).

```json
{
  "schema_version": 1,
  "event_id": "uuid5(replay_run_id, machine_id, event_time)",
  "machine_id": "compressor-001",
  "source": "replay:metropt3",
  "replay_run_id": "uuid",
  "event_time": "2020-04-18T00:00:00Z",
  "readings": {
    "tp2_bar": 0.0, "tp3_bar": 0.0, "h1_bar": 0.0, "dv_pressure_bar": 0.0,
    "reservoirs_bar": 0.0, "motor_current_a": 0.0, "oil_temperature_c": 0.0
  },
  "signals": {
    "comp": false, "dv_electric": false, "towers": false, "mpg": false, "lps": false,
    "pressure_switch": false, "oil_level": false, "caudal_impulses": false
  }
}
```
Values above are placeholders, not dataset rows.

## Rules
- `event_time` is the dataset's original timestamp. The source states no time zone, so treating it
  as UTC is an assumption shown in the UI.
- `ingested_at` is set by the server. "Data freshness" uses `ingested_at`; charts use `event_time`.
- Unique key: (`machine_id`, `replay_run_id`, `event_time`). Redelivery is ignored; a new replay run is allowed.
- Unknown fields and non-finite numbers are rejected.
- Invalid events go to a rejected-events table with the reason.
- Ordering is not guaranteed; consumers order by `event_time`. `machine_id` would be the key if a broker were added (ADR-0014).
- One event per CSV row (about every 10 seconds of dataset time). The unnamed first CSV column is
  not sent.

## CSV mapping

| CSV column | Event field | Unit or values |
|---|---|---|
| `timestamp` | `event_time` | `2020-02-01 00:00:00`, no time zone; sent as UTC |
| `TP2` | `readings.tp2_bar` | bar |
| `TP3` | `readings.tp3_bar` | bar |
| `H1` | `readings.h1_bar` | bar |
| `DV_pressure` | `readings.dv_pressure_bar` | bar |
| `Reservoirs` | `readings.reservoirs_bar` | bar |
| `Oil_temperature` | `readings.oil_temperature_c` | °C |
| `Motor_current` | `readings.motor_current_a` | A |
| `COMP` | `signals.comp` | `0.0` / `1.0` to false / true |
| `DV_eletric` (spelled so in the file) | `signals.dv_electric` | `0.0` / `1.0` |
| `Towers` | `signals.towers` | `0.0` / `1.0` |
| `MPG` | `signals.mpg` | `0.0` / `1.0` |
| `LPS` | `signals.lps` | `0.0` / `1.0` |
| `Pressure_switch` | `signals.pressure_switch` | `0.0` / `1.0` |
| `Oil_level` | `signals.oil_level` | `0.0` / `1.0` |
| `Caudal_impulses` | `signals.caudal_impulses` | `0.0` / `1.0` |
