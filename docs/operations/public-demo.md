# The public demonstration
https://forgesight-two.vercel.app, online since 2026-12-31.

What runs where, and why it can only be looked at: [ADR-0016](../decisions/ADR-0016-public-demo.md).

| Part | Service | Settings |
|---|---|---|
| Web app | Vercel, folder `web` | `BACKEND_URL` = the API's address, `PUBLIC_DEMO` = `true`; both are read while building |
| API | Render, [`render.yaml`](../../render.yaml) | `DATABASE_URL` = the restricted account, `PUBLIC_DEMO` = `true` |
| Database | Neon, Frankfurt | Filled once, as below |

Only the restricted account `forgesight_app` goes to Render. The owner's address stays on the laptop.

## Fill the database
The data is made on a laptop in a database of its own, never in the one that is used daily.

1. Start a second copy of the app with an empty database, replay 1 to 15 July 2020, 18:40, and start an
   investigation for each alert of the leak. Wait for the explanations.
2. With `PUBLIC_DEMO=true`, run `python -m app.cli prepare-public-demo`. It leaves one usable account,
   the guest. It refuses to run without that setting, because it disables every other account.
3. Create the tables on Neon: `python -m alembic upgrade head`, with the owner's address in
   `MIGRATION_DATABASE_URL` and the restricted account, with a new long password, in `DATABASE_URL`.
4. Copy the rows as the owner: `pg_dump --data-only`, then `psql` into Neon. Leave out
   `alembic_version`, `machines`, `sessions`, `audit_log` and `telemetry_inbox`.

## Check after a change
- The page opens and "Look around" leads to the overview with the alert.
- `/api/health` and `/api/docs` answer 404, and so do `/health` and `/docs` on the API's own address.
- `POST /api/auth/login` answers 403.
