# Threat model (M1, updated for M2)

Scope: sign-in, sessions, roles, user administration, the audit log and the web app with its
`/api` proxy (M1); telemetry ingestion with service keys, the worker, the replayer and the machine
pages (M2). Updated when a milestone adds a new entry point
(ingestion in M2, documents in M4, the LLM in M5, MCP in M6, Kafka in M7).

ForgeSight is a portfolio project that runs on one laptop and replays a public dataset. Nothing in
it controls equipment. The goal is still to build it the way a real internal tool would be built.

## What is protected
- Accounts and sessions: whoever holds a session acts with that person's role.
- The audit log: it must show who did what, and must not be changed afterwards.
- User data: names, emails, roles. Passwords are stored only as Argon2 hashes.
- Availability of sign-in for real users.

## Trust boundaries
1. Browser and web server (Next.js). Everything from the browser is untrusted.
2. Web server and API (FastAPI). `/api/*` is forwarded unchanged; the API checks every request
   itself and does not trust the web server's decisions.
3. API and Postgres. The API connects as `forgesight_app`, a restricted role. Migrations use the
   owner role, which the running API never has.
4. Command line (`app.cli create-admin`, `create-ingest-key`, `revoke-ingest-key`): needs shell
   access to the machine and the `.env` file.
5. Replayer and ingest API (M2). `POST /ingest/events` accepts only a service key with the ingest
   scope, never a user session; the key is the only thing that separates real replay data from
   anything else sent to that address.
6. Inbox and worker (M2). The worker trusts nothing in the inbox: it validates each event again
   and sets aside one that keeps failing.

## STRIDE

| Threat | Example | In place | Open |
|---|---|---|---|
| **Spoofing** | Guessing a password; stealing a session; sending readings without the replayer's key | Argon2 hashes, 12 to 128 character passwords. 256-bit random session tokens in an HttpOnly, Secure, SameSite=Strict cookie. 5 failed sign-ins per email in 15 minutes, then a block. Ingest keys are 256-bit random, shown once, stored as SHA-256, revocable, and refused requests are audited. | No password change or reset yet; the admin sets the first password and hands it over. No second factor. A stolen ingest key can send believable readings for any machine until it is revoked; keys are not limited to a machine. |
| **Tampering** | Cross-site request that disables a user; edited request bodies; forged or replayed telemetry | CSRF token in a header on every state-changing request, plus SameSite=Strict. Pydantic validation with fixed fields (`extra="forbid"` on changes). Parameterised SQL through SQLAlchemy. Events are checked against a strict contract (finite numbers, booleans, time zone, known machine); a resent event is stored once because of the (machine, run, time) key. Rejected events are kept with the reason. | No security headers yet (Content-Security-Policy, `frame-ancestors`), so a page could frame the app (clickjacking). Values within the contract are not checked for plausibility, on purpose: unusual values are what detection (M3) must see. |
| **Repudiation** | "I never disabled that account" | Audit entry for sign-in, sign-out, refused requests, refused permissions and every admin change, with actor, time and request ID. The request ID is shown in error states and returned in `X-Request-ID`. | Entries are not chained or signed; the database owner can still change them (see Tampering of the log below). |
| **Information disclosure** | Finding which emails have accounts; leaking passwords through errors; learning which machines exist | Same answer for unknown email, wrong password and disabled account, with a dummy hash check so timing is similar. The audit log stores a SHA-256 of the typed email, never the text. Validation errors do not echo submitted values. Only token hashes are stored. An unknown machine and one not assigned to the user get the same 404. | The API's OpenAPI description is reachable through the proxy at `/api/openapi.json`; it lists endpoints but grants nothing. `/health` needs no sign-in and shows the inbox count and the worker's last run. Both to be limited outside development at hardening (M9). |
| **Denial of service** | Locking someone out on purpose; flooding sign-in; flooding ingestion | The failed-sign-in limit is serialised per email so parallel requests cannot pass it. Ingestion refuses bodies over 2 MB or without a length, and batches over 1,000 events. The worker takes at most 3,000 events per transaction, and a failing event is set aside after 3 attempts so it cannot block the rest. Chart ranges are limited to 92 days and 1,000 buckets. | Anyone who knows an email can block it for 15 minutes. No limit across many emails or per client, no request rate limit on ingestion, and no body size limit on other endpoints. Acceptable on a laptop; required before any shared deployment. |
| **Elevation of privilege** | An operator calling admin APIs; an admin removing the last admin | Permissions are checked in the service layer on every call, and refusals are audited. The web app only hides links; the API decides. The last active admin cannot be disabled or demoted. Disabling a user revokes their sessions. The web app does not offer actions on your own account. Machine scoping: users see only assigned machines (admins all), checked on every machine request; refusals are audited as `machine.view` denied. | None known for M2 features. |

### Tampering of the audit log
The application role can only insert and read `audit_log` (no update or delete grant), so a bug or
an injected query in the API cannot rewrite history. The database owner can. Hash chaining or
shipping entries to separate storage is possible later, but out of scope for a single-laptop
project; this is a stated limit, not a hidden one.

## Supply chain and secrets
- Dependencies are pinned in `backend/uv.lock` and `web/package-lock.json`; CI installs from the
  lock files (`uv sync --locked`, `npm ci`). No automated vulnerability alerts yet; enabling
  Dependabot alerts on the repository is free and is the next step.
- `.env` is ignored by git. CI uses throwaway credentials for a database that exists only inside
  the runner.

## Review
Checked against the code on 2026-12-26 (`identity/auth.py`, `identity/api.py`,
`identity/permissions.py`, `identity/admin.py`, `audit/`, migration 0001, `web/src/proxy.ts`,
`web/src/lib/server/session.ts`). M2 additions checked on 2026-12-26
(`identity/service_credentials.py`, `telemetry/`, `app/main.py`, `app/worker.py`,
`app/replayer.py`, migrations 0002 to 0004).
