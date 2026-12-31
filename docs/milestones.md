# Milestones

Every milestone ends runnable, tested, and with its own frontend slice.

| M | Backend / AI | Frontend slice | Done when |
|---|---|---|---|
| 0 | Design documents, ADRs | Screen map | Documents reviewed and approved |
| 1 | Repo, Postgres, migrations, CI, login, roles, audit log | App shell, login, role-aware navigation, admin user list, audit viewer | Unauthorized requests are rejected and audited |
| 2 | Dataset download and exploration, replayer, ingestion, worker, query API | Fleet, machine detail, sensor charts, "REPLAYED DATA" banner | Redelivered event is stored once |
| 3 | Rule baseline, anomaly model, alert lifecycle | Alerts list and detail | Evaluation report reproduces from a clean clone |
| 4 | Document ingestion, retrieval, citations | Knowledge base, passage viewer | Unanswerable question gets "insufficient evidence" |
| 5 | Evidence collector, explanation, tickets | Investigation workspace, tickets | Every claim links to collected evidence |
| 6 | Optional, after M9 (ADR-0014): MCP server over the same tool layer | None beyond audit filters | Unauthorized tool call fails and is audited |
| 7 | Dropped (ADR-0014): Kafka publisher and consumer | None | Not built |
| 8 | Product polish | Overview dashboard, responsive and accessibility pass | Main journeys pass end-to-end tests |
| 9 | Hardening, documents, publishing; Kubernetes optional | Screenshots, demo video | Public README is accurate |

Order after M5: M8, then M9. Between M5 and M8 (2026-12-30) the whole app was put into Docker
Compose, one command to start it; Ollama stays outside and optional. M8 (2026-12-30) redesigned
every screen, and an open page now follows a replay as its readings arrive (`docs/plans/m8.md`).
M9 is the last milestone; it was finished on 2026-12-31 (`docs/plans/m9.md`).

LangGraph was evaluated at M5 and is not used (ADR-0015).
