# ADR-0005: Code collects evidence, LLM explains it
Status: Accepted (2026-12-25)

**Decision.** Evidence is gathered and validated by application code. The LLM gets that package and
no tools that change data.
**Why.** Testable, auditable, and suited to small local models.
**Consequences.** Less open-ended than a free agent. MCP (M6) still exposes read tools to outside
clients, whose reasoning is outside this guarantee.
