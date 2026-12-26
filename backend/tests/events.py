"""Builds telemetry events for tests."""

import uuid

RUN = uuid.uuid4()
DELETE = object()


def make_event(seconds: int = 0, **changes) -> dict:
    """A valid event; `changes` sets nested fields, e.g. readings__tp2_bar=1.0."""
    event = {
        "schema_version": 1,
        "event_id": str(uuid.uuid4()),
        "machine_id": "compressor-001",
        "source": "replay:metropt3",
        "replay_run_id": str(RUN),
        "event_time": f"2020-02-01T00:{seconds // 60:02d}:{seconds % 60:02d}Z",
        "readings": {
            "tp2_bar": -0.012,
            "tp3_bar": 9.358,
            "h1_bar": 9.34,
            "dv_pressure_bar": -0.024,
            "reservoirs_bar": 9.358,
            "motor_current_a": 0.04,
            "oil_temperature_c": 53.6,
        },
        "signals": {
            "comp": True,
            "dv_electric": False,
            "towers": True,
            "mpg": True,
            "lps": False,
            "pressure_switch": True,
            "oil_level": True,
            "caudal_impulses": True,
        },
    }
    for path, value in changes.items():
        target = event
        *parents, last = path.split("__")
        for part in parents:
            target = target[part]
        if value is DELETE:
            del target[last]
        else:
            target[last] = value
    return event
