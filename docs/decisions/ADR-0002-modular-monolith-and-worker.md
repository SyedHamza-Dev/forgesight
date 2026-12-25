# ADR-0002: Modular monolith with one background worker
Status: Accepted (2026-12-25)

**Decision.** One Python codebase, two processes (API, worker).
**Why.** One developer, one deployment, simple transactions and tests.
**Consequences.** Module boundaries need discipline and review. Splitting later needs a new ADR.
