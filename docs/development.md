# Development

How to change, test and feed ForgeSight. To only start it, see [the README](../README.md#run-it).
Commands run from the repository root unless a line says otherwise.

## Replay the whole dataset
Download it once with `experiments/download_metropt3.py`
([experiments/README.md](../experiments/README.md)), then create an ingest key. The key is shown once;
keep it out of shell history files and the repository.

```bash
docker compose exec api python -m app.cli create-ingest-key replayer
$env:FORGESIGHT_INGEST_KEY = "fs_ingest_..."          # PowerShell; bash: export FORGESIGHT_INGEST_KEY=...
docker compose --profile app run --rm -v "./data:/srv/data:ro" -e FORGESIGHT_INGEST_KEY api python -m app.replayer --api-url http://api:8000 --backfill
```

`--backfill` sends the whole dataset as fast as possible; `--speed 60` instead sends one dataset
minute per real second. Each run gets a new `replay_run_id`. `--from` and `--to` choose dates
(default: February to August 2020). The pages show the run that is receiving readings; when none is,
the one that reaches furthest into the dataset. A lost or exposed key is revoked with
`app.cli revoke-ingest-key replayer`; a revoked name stays on record for the audit log, so create the
new key under a new name (for example `replayer-2`).

## Develop
To change code with instant reload, run only the database in Docker and the rest directly. Needs
[uv](https://docs.astral.sh/uv/) (it installs Python 3.12 itself) and Node.js 22 or later. Stop the
containers first (`docker compose --profile app stop`): both ways use ports 8000 and 3000.

```bash
docker compose up -d --wait                                  # the database only
cd backend
uv sync
uv run python -m alembic upgrade head
# http://127.0.0.1:8000/docs
uv run python -m uvicorn app.main:app --port 8000 --reload --timeout-keep-alive 3600
uv run python -m app.worker                                  # a second terminal
cd web && npm install && npm run dev                         # a third one: http://localhost:3000
```

The worker moves events accepted by `POST /ingest/events` into stored readings, scores each
completed 5-minute window, keeps the alerts
([ADR-0011](decisions/ADR-0011-model-files-and-inference.md)) and writes the explanations of
investigations, one at a time. `/health` on the API's own port shows the detection mode; like `/docs`,
it is not reachable through the web app. The web app sends `/api/*` to
`BACKEND_URL` (default `http://127.0.0.1:8000`), which `npm run build` writes into the build.
`/design` shows the design system in development only.

Checks without any Python on the machine, from the repository root:

```bash
docker compose run --rm --build tests                                                    # pytest
docker compose run --rm tests sh -c "ruff check --no-cache . && ruff format --check --no-cache ."
```

Checks (from `backend/`):

```bash
uv run ruff check .
uv run ruff format --check .
uv run python -m pytest                      # needs the database
uv run python -m pytest -m "not integration" # without it
```

Checks (from `web/`):

```bash
npm run typecheck  # generates the Next.js route types, then runs tsc
npm run lint
npm run build
npm run test:e2e   # browser tests; needs the database container, uv, and ports 3001 and 8001 free
```

The browser tests start their own API (on a throwaway `forgesight_e2e` database, removed
afterwards) and their own web build, so they do not touch your development data. Locally they use
the installed Microsoft Edge; elsewhere run `npx playwright install chromium` once. With
`FORGESIGHT_E2E_DOCKER=1` set, their API runs in Docker instead of through uv.

GitHub Actions runs all of these checks on every push and pull request
([workflow](../.github/workflows/ci.yml)).

## Troubleshooting
- **"An Application Control policy has blocked this file"** (Windows): Smart App Control blocks
  the launcher programs in `backend/.venv/Scripts`. Run tools as modules, as shown above:
  `uv run python -m pytest`, `uv run python -m uvicorn ...`, never `uv run pytest`.
- **"no pq wrapper available ... An Application Control policy has blocked this file"** (Windows):
  Smart App Control blocks the database driver's own files, which can start on a day when nothing
  changed. Running it as a module does not help; run the app and its tests in Docker ([README](../README.md#run-it)).
- **Port already in use**: something else listens on 5432, 8000, 3000 (or 3001 and 8001 for the
  browser tests). Find it with `Get-NetTCPConnection -LocalPort 8000` (PowerShell) and stop it,
  or use another port.
- **Health check says `"database": "unavailable"`**: start Docker Desktop, then run
  `docker compose up -d --wait` again.
- **"The ForgeSight API is not responding"** in the web app: the backend is not running on
  `BACKEND_URL`.
- **Signed out after a while**: sessions end after 30 minutes without use or 8 hours in total.
