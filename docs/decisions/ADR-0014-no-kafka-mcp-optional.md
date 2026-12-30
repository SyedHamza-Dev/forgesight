# ADR-0014: No Kafka; the MCP server is optional and comes last
Status: Accepted (2026-12-30). Replaces the M7 part of ADR-0003.

**Context.** ADR-0003 put a publisher interface in front of ingestion and planned Kafka for M7.
ADR-0007 asks for a measured need before infrastructure is added. After M5's investigation
workspace, the remaining plan was reviewed for what the project needs.

**Decision.**
- Kafka is not built, and M7 is dropped with its ingestion health page.
- The MCP server (M6) is optional. If it is built, it comes after M9.
- The order is now M5, M8, M9.

**Why.**
- There is one machine, replayed on one laptop. Postgres takes the full dataset (1,516,948 events)
  without a broker.
- What M7 was meant to show already holds: a worker that crashes before it commits loses no events,
  and a redelivered event is stored once (`backend/tests/test_worker.py`).
- A broker would use memory the local language model needs, for no measured gain.
- An MCP server would be useful for asking about alerts from an AI assistant, but nothing in the
  product depends on it, and its authentication is still undecided (ADR-0008).

**Consequences.** The publisher interface stays: it costs one small class and keeps the choice open.
The project shows no broker experience, and must not claim any.

**Revisit when.** Several machines or several independent consumers need the events, or the Postgres
inbox is measured to fall behind.
