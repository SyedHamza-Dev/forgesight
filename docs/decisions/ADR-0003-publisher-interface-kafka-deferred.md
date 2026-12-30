# ADR-0003: Publisher interface now, Kafka at M7
Status: Accepted (2026-12-25); Kafka at M7 dropped by ADR-0014 (2026-12-30)

**Decision.** Ingestion goes through `EventPublisher.publish(event)`. First implementation writes to
a Postgres inbox table consumed by the worker.
**Why.** Current volume does not need a broker.
**Consequences.** Consumers must be idempotent from the start, because delivery is at least once.
The interface hides the transport, not Kafka's offsets or partition behaviour; M7 includes real consumer work.
