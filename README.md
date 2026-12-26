# ForgeSight (working name)

Advisory maintenance-investigation platform for an air compressor, built as a portfolio project.
It replays a public historical dataset (MetroPT-3). It is **not** connected to any real equipment
and it cannot control anything.

**Status:** M1 in progress (step 1.5e: browser tests).

## Run locally
Needs Docker Desktop and [uv](https://docs.astral.sh/uv/).

```bash
cp .env.example .env        # then replace both placeholder passwords
docker compose --env-file .env -f infra/docker/compose.yaml up -d --wait
cd backend
uv sync
uv run python -m alembic upgrade head       # create tables and the application role
uv run python -m app.cli create-admin       # prompts for email, name and password
uv run python -m uvicorn app.main:app --port 8000 --reload   # http://127.0.0.1:8000/docs
```

Web app (needs Node.js 22 or later; a second terminal):

```bash
cd web
npm install
npm run dev        # http://localhost:3000, sign in with the admin created above
```

The web app sends `/api/*` requests to the backend at `BACKEND_URL` (default
`http://127.0.0.1:8000`). For a production build, set `BACKEND_URL` for both `npm run build`
and `npm start`: the build bakes the proxy target in, and the server reads it for session checks.
`/design` shows the design system in development only.

Checks (from `backend/`):

```bash
uv run ruff check .
uv run ruff format --check .
uv run python -m pytest                      # needs the database
uv run python -m pytest -m "not integration" # without it
```

Checks (from `web/`):

```bash
npx tsc --noEmit
npm run lint
npm run build
npm run test:e2e   # browser tests; needs the database container, uv, and ports 3001 and 8001 free
```

The browser tests start their own API (on a throwaway `forgesight_e2e` database, removed
afterwards) and their own web build, so they do not touch your development data. Locally they use
the installed Microsoft Edge; elsewhere run `npx playwright install chromium` once.

## Documents
- [Blueprint](docs/blueprint.md) (original vision; ADRs take precedence where they differ)
- [Milestones](docs/milestones.md)
- [Cross-cutting requirements](docs/requirements.md)
- [System overview](docs/architecture/system-overview.md)
- [Event contract](docs/architecture/event-contract.md)
- [Dataset exploration plan](docs/data/dataset-exploration-plan.md)
- [Frontend screen map](docs/frontend/screen-map.md)
- [Access control and audit](docs/security/access-control.md)
- [Decision records](docs/decisions/)
