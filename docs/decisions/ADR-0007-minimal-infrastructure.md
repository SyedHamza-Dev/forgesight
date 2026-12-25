# ADR-0007: Only Postgres and local processes at first
Status: Accepted (2026-12-25)

**Decision.** No Redis, Kafka, Kubernetes, object storage or metrics stack in the initial build.
Uploaded files stay on local disk.
**Revisit when.** A measured need appears; record it in a new ADR.
