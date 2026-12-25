# Telemetry event contract (proposal, schema_version 1)

Column names and units must be verified against the downloaded CSV before M2.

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
- Ordering is not guaranteed; consumers order by `event_time`. `machine_id` is the future Kafka key.
- The CSV column spelled `DV_eletric` (to verify) maps to `dv_electric`.
