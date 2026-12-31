# Access control and audit

## Roles (deny by default)
| Action | Operator | Engineer | Admin |
|---|---|---|---|
| View assigned machines, readings, alerts | yes | yes | yes (all) |
| Acknowledge alert | yes | yes | yes |
| Resolve alert | no | yes | yes |
| Run investigation | no | yes | yes |
| View tickets | assigned machines | assigned machines | all |
| Create or update tickets | no | yes | yes |
| Search and read documents for everyone | yes | yes | yes |
| Read restricted documents (for example DOC-07, routine maintenance) | no | yes | yes |
| Upload documents | no | no | yes |
| Manage users, roles, assignments | no | no | yes |
| View audit log | no | no | yes |

The replayer has a separate service credential that can only publish events.

## Rules
- Checked on the server, in the service layer, so API and MCP share it.
- Machine scoping applies to lists, detail, documents and tool calls.
- Investigations run with the caller's permissions, never a system account.

## Sessions and login
- A session ends after 8 hours, after 30 minutes without use, at logout, or when the user is disabled.
- Cookies are Secure and SameSite=Strict; the session cookie is HttpOnly. Only token hashes are stored.
- State-changing requests need the session's CSRF token in `X-CSRF-Token`. Login accepts JSON only.
- 5 failed logins for one email within 15 minutes block that email until the window passes.
- The audit log records a hash of the typed email, never the text.
- Known limits: someone who knows an email can block it for 15 minutes, and there is no limit
  across many different emails.

## In the public demonstration
Nobody signs in with a password. Every visitor is the guest, an operator who may only look; every
change is refused for all roles (`backend/app/public_demo.py`, ADR-0016).

## Implemented so far (M1)
- `users.manage` and `audit.view` are admin only; checked in the service layer
  (`identity/permissions.py`). Other rows of the table arrive with their features.
- Disabling a user ends their sessions. The last active admin cannot be disabled or demoted.

## Implemented so far (M2)
- `/machines` lists only the caller's assigned machines; `machines.view_all` (admin) sees all.
- A machine that is unknown or not assigned gets the same 404 on `/machines/{id}/latest` and
  `/series`, so a user cannot learn which machines exist. The refusal is audited as
  `machine.view` denied.
- The ingest API accepts only an ingest key, never a user session.

## Implemented so far (M3)
- `/alerts` lists only alerts of the caller's machines (all machines for admin), from the one
  replay run of each machine that is shown (since M8: `docs/plans/m8.md`). Filtering by a machine
  the caller may not see is a 404, audited as `machine.view` denied.
- `/alerts/{id}` gives the same 404 for an unknown alert and one on another machine, audited as
  `alert.view` denied.
- `alerts.acknowledge` (operator, engineer, admin) and `alerts.resolve` (engineer, admin) are
  checked in `alerts/service.py` before the alert is looked up, so a refusal reveals nothing.
  Both changes are audited as allowed, or failed when the alert was already acknowledged or
  resolved (409). Resolving needs an outcome and a non-blank note.

## Implemented so far (M4)
- Documents are imported from the command line only (`app.cli import-documents`), which needs
  shell access; there is no upload yet. Each import is audited as `document.import`.
- Every document has an audience: `all` or `engineer`. Search only looks at passages whose
  document the caller may read; `documents.read_restricted` (engineer, admin) adds the
  restricted ones (`knowledge/search.py`). Search is not machine-scoped: the documents describe
  the compressor type, not one machine.
- `POST /knowledge/search` returns at most 3 passages the caller may read, each with document,
  section and demonstration label. Each search is audited as `document.search` without the
  question text, which may hold details people did not mean to keep.
- `GET /knowledge/documents` lists only readable documents. `GET /knowledge/documents/{id}`
  answers 404 for both an unknown and a restricted document, so an operator cannot learn which
  restricted documents exist; each such refusal is audited as `document.view` denied.

## Implemented so far (M5)
- `investigations.start` (engineer, admin) is checked in `investigations/service.py` before the
  alert is looked up. `POST /investigations` then needs an alert the caller may see; otherwise
  it answers 404 "Alert not found.", audited as `alert.view` denied. A started investigation is
  audited as `investigation.start`.
- `GET /investigations/{id}` is machine-scoped like alerts: an unknown investigation and one on
  another machine get the same 404, audited as `investigation.view` denied.
  `GET /investigations?alert_id=` lists an alert's investigations only for an alert the caller
  may see (otherwise 404, audited as `alert.view` denied).
- Operators may open investigations of their machines, so the evidence package searches only
  documents for everyone: a restricted passage never reaches an operator through it.
- The application role may insert and read investigations, not update or delete them, so a
  stored evidence package cannot change.
- The worker writes the explanation from the stored package alone; it reads nothing the person
  who started the investigation could not see. The API shows only the items that passed code's
  checks, with a count of the dropped ones; their text stays in the database for evaluation.
- `tickets.manage` (engineer, admin) is checked in `tickets/service.py` before anything is looked
  up. Creating a ticket needs an investigation the caller may see (otherwise 404, audited as
  `investigation.view` denied). Everyone who may see the machine reads its tickets; an unknown
  ticket and one on another machine get the same 404, audited as `ticket.view` denied.
- Creating and changing a ticket is audited as `ticket.create` and `ticket.update`. An
  investigation has at most one ticket; a second one is refused (409, audited as failed). The
  application role may change only a ticket's status and priority, and may only add to its history.

## Implemented so far (M8)
- `GET /overview` counts only what the caller may open: alerts, investigations and tickets of
  their machines. Without machines every count is zero.
- `GET /detection/february` needs a session. It returns February's normal range from the model
  files: the same for everyone, and nothing about a particular machine's present state.
- Opening the start page is not audited, like the other lists; opening something refused still is.
- `GET /machines/{id}/readings`, which a page asks once a second while readings arrive, checks the
  session and the machine on every request, with the same 404 and audit entry as `/latest`.
- Pages refresh themselves while their tab is visible, and that counts as use of the session: the
  30 minutes start when the tab is left or closed. The limit of 8 hours holds in any case.
- `app.cli demo` needs shell access, like the other commands. It creates its own ingest key and
  revokes it when it ends, also after an error or Ctrl+C.

## Audit entry
actor, actor type, action, resource type and id, outcome (allowed / denied / failed), timestamp (UTC),
request id. No passwords, tokens or document contents. The application can insert and read
audit rows, not update or delete them. Retention is a configurable prototype setting.

## Threat outline (full STRIDE pass at M1, revisited each milestone)
- Stolen credentials or session.
- Missing object-level check on an endpoint.
- Prompt injection from documents or ticket notes.
- Forged or replayed telemetry.
- Secrets or personal data in logs.
- Vulnerable dependency.
- Resource exhaustion from uploads or repeated investigations.

## Privacy and regulation (engineering notes, not legal advice)
Demo uses invented user accounts. Which rules a real deployment would have to look at:
[regulatory notes](regulatory-notes.md).
