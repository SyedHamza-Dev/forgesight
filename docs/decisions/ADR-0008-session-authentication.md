# ADR-0008: Server-side sessions in Postgres
Status: Accepted (2026-12-25)

**Decision.** Email and password, Argon2 hashing, opaque session token in an HttpOnly, Secure,
SameSite cookie; CSRF protection on state-changing requests; login rate limit. No self-registration.
Web and API are served from one origin through the Next.js proxy.
**Why.** Sessions can be revoked at once; no token handling in browser JavaScript.
**Alternatives.** JWT (harder revocation), external OIDC provider (extra service, can come later).
**Open.** MCP authentication is decided if M6 is built (ADR-0014).
