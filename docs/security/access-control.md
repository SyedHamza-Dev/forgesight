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
| Upload documents | no | no | yes |
| Manage users, roles, assignments | no | no | yes |
| View audit log | no | no | yes |

The replayer has a separate service credential that can only publish events.

## Rules
- Checked on the server, in the service layer, so API and MCP share it.
- Machine scoping applies to lists, detail, documents and tool calls.
- Investigations run with the caller's permissions, never a system account.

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
Demo uses invented user accounts. Regulatory assessment is written at M9 from current primary sources.
