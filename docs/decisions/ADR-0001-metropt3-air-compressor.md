# ADR-0001: MetroPT-3, air compressor
Status: Accepted (2026-12-25)

**Context.** Model, event schema and demo must describe the same equipment.
**Decision.** MetroPT-3 is the primary dataset; the demo replays it.
**Why.** Sensor time series, CC BY 4.0, company failure reports.
**Consequences.** Anomaly detection only; four events. Failure-risk prediction is out of v1.
No random-value simulator in v1. Manuals and maintenance history must be written by us and labelled synthetic.
**Alternatives.** AI4I (synthetic, not a time series), C-MAPSS (jet engine), CWRU / Paderborn (bearing lab data).
