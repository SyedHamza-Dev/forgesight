# ADR-0004: Single organization; RBAC and audit from M1
Status: Accepted (2026-12-25)

**Decision.** No multi-tenancy in v1. Three roles plus machine assignment. Audit from the first endpoint.
**Consequences.** Adding tenants later means a migration and a review of every query.
