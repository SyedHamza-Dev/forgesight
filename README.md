# ForgeSight (working name)

Advisory maintenance-investigation platform for an air compressor, built as a portfolio project.
It replays a public historical dataset (MetroPT-3). It is **not** connected to any real equipment
and it cannot control anything.

## What it does
1. **Replays** the dataset through an ingest API and a worker into Postgres.
2. **Detects** unusual behaviour with two detectors, a rule baseline and an Isolation Forest, and
   raises alerts. An alert is a reason to look, not a confirmed fault.
3. **Collects evidence** for an alert with code: measured facts, earlier alerts, data problems and
   passages from seven demonstration documents (written for this project, not by a manufacturer).
4. **Explains** that evidence with a small language model that runs on the laptop. Code checks
   every sentence and drops those that cite no evidence or claim certainty.
5. **Leaves the decision to a person**, who can create a maintenance ticket.

Around this: sign-in, three roles, access per machine, and an audit log.

## What the tests showed
Each part was tested once on data kept aside, under rules written beforehand.

| Part | Result | What it means |
|---|---|---|
| Detectors ([report](docs/ml/evaluation-report.md)) | Both caught 4 of 4 reported failures | None early, only once the failure was under way. Isolation Forest did not beat the simple rules. |
| Document search ([report](docs/ml/retrieval-report.md)) | Right section in the first three for 11 of 13 questions; 12 of 17 answer-or-refuse decisions right | A passage is a place to read, not proof. |
| Explanations ([report](docs/ml/investigation-report.md)) | 115 of 115 sentences cited existing evidence; all important evidence cited in 8 of 10 cases | The model mostly repeats the facts and suggests an air leak in every case. Read the evidence first. |

**Status:** M1 to M5 done. Next: polish of the screens (M8), then hardening, screenshots and a demo
(M9). Kafka and LangGraph were considered and left out
([ADR-0014](docs/decisions/ADR-0014-no-kafka-mcp-optional.md),
[ADR-0015](docs/decisions/ADR-0015-no-langgraph.md)).

## Data
[MetroPT-3](https://archive.ics.uci.edu/dataset/791/metropt+3+dataset) by Davari, Veloso, Ribeiro
and Gama, UCI Machine Learning Repository, CC BY 4.0: one compressor of a metro train, February to
August 2020, readings about every 10 seconds. Limits that matter for any claim made here: about
18% of the period has no data, only four failures are reported (all air leaks), the oil level
signal's meaning is unconfirmed, and the current levels in the data description do not match the
data. Details: [exploration report](docs/data/exploration-report.md).

## Run locally
Needs Git, Docker Desktop, [uv](https://docs.astral.sh/uv/) (it installs Python 3.12 itself) and
Node.js 22 or later. About 2 GB of RAM while everything runs, most of it Docker and Postgres.
Ollama adds about 340 MB for document search and about 3 GB while an explanation is written
([measurements](docs/operations/resource-usage.md)).

```bash
cp .env.example .env        # PowerShell: Copy-Item .env.example .env; then replace both placeholder passwords
docker compose --env-file .env -f infra/docker/compose.yaml up -d --wait
cd backend
uv sync
uv run python -m alembic upgrade head       # create tables and the application role
uv run python -m app.cli create-admin       # prompts for email, name and password
uv run python -m app.cli import-documents   # the demonstration documents in knowledge/demo/
uv run python -m uvicorn app.main:app --port 8000 --reload   # http://127.0.0.1:8000/docs
```

Optional: install [Ollama](https://ollama.com) (free, runs locally) and pull two models.

```bash
ollama pull nomic-embed-text   # 274 MB, document search by meaning; then run import-documents again
ollama pull llama3.2:3b        # 2 GB, explanations of investigations
```

Without them, document search uses keywords only
([ADR-0012](docs/decisions/ADR-0012-embeddings-ollama-plain-vectors.md)) and an investigation
shows its evidence without an explanation
([ADR-0013](docs/decisions/ADR-0013-local-language-model.md)).

Web app (a second terminal):

```bash
cd web
npm install
npm run dev        # http://localhost:3000, sign in with the admin created above
```

The web app sends `/api/*` requests to the backend at `BACKEND_URL` (default
`http://127.0.0.1:8000`). For a production build, set `BACKEND_URL` for both `npm run build`
and `npm start`: the build bakes the proxy target in, and the server reads it for session checks.
`/design` shows the design system in development only.

Telemetry worker (a third terminal, from `backend/`). It moves events accepted by
`POST /ingest/events` into stored readings, scores each completed 5-minute window with the
detectors in `backend/models/detectors-v1/` and keeps the alerts ([ADR-0011](docs/decisions/ADR-0011-model-files-and-inference.md)).
It also writes the explanations of investigations, one at a time, a minute or two each on a CPU.
`/health` shows the detection mode. Ctrl+C finishes the current batch and stops:

```bash
uv run python -m app.worker
```

Replay the dataset (from `backend/`, with the API and the worker running). Download it first with
`experiments/download_metropt3.py` ([experiments/README.md](experiments/README.md)). The replayer
needs an ingest key, shown once when created; keep it out of shell history files and the repository:

```bash
uv run python -m app.cli create-ingest-key replayer   # prints the key once
$env:FORGESIGHT_INGEST_KEY = "fs_ingest_..."          # PowerShell; bash: export FORGESIGHT_INGEST_KEY=...
uv run python -m app.replayer --backfill              # the whole dataset, as fast as possible
uv run python -m app.replayer --speed 60              # or one dataset minute per real second
```

Each run gets a new `replay_run_id`. `--from` and `--to` choose dates (default: the whole dataset,
February to August 2020). The alert pages show the newest run. A lost or exposed key is revoked
with `uv run python -m app.cli revoke-ingest-key replayer`; a revoked name stays on record for the
audit log, so create the new key under a new name (for example `replayer-2`).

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
the installed Microsoft Edge; elsewhere run `npx playwright install chromium` once.

GitHub Actions runs all of these checks on every push and pull request
([workflow](.github/workflows/ci.yml)).

## Troubleshooting
- **"An Application Control policy has blocked this file"** (Windows): Smart App Control blocks
  the launcher programs in `backend/.venv/Scripts`. Run tools as modules, as shown above:
  `uv run python -m pytest`, `uv run python -m uvicorn ...`, never `uv run pytest`.
- **"no pq wrapper available ... An Application Control policy has blocked this file"** (Windows):
  Smart App Control blocks the database driver's own files, which can start on a day when nothing
  changed. Running it as a module does not help.
- **Port already in use**: something else listens on 5432, 8000, 3000 (or 3001 and 8001 for the
  browser tests). Find it with `Get-NetTCPConnection -LocalPort 8000` (PowerShell) and stop it,
  or use another port.
- **Health check says `"database": "unavailable"`**: start Docker Desktop, then run the
  `docker compose ... up -d --wait` line again.
- **"The ForgeSight API is not responding"** in the web app: the backend is not running on
  `BACKEND_URL`.
- **Signed out after a while**: sessions end after 30 minutes without use or 8 hours in total.

## Documents
- [Blueprint](docs/blueprint.md) (original vision; ADRs take precedence where they differ)
- [Milestones](docs/milestones.md)
- [Cross-cutting requirements](docs/requirements.md)
- [System overview](docs/architecture/system-overview.md)
- [Event contract](docs/architecture/event-contract.md)
- [Dataset exploration plan](docs/data/dataset-exploration-plan.md) and [report](docs/data/exploration-report.md)
- [M2 plan](docs/plans/m2.md), [M3 plan](docs/plans/m3.md), [M4 plan](docs/plans/m4.md) and [M5 plan](docs/plans/m5.md)
- [Evaluation protocol](docs/ml/evaluation-protocol.md), [validation report](docs/ml/validation-report.md)
  and [evaluation report](docs/ml/evaluation-report.md)
- [Retrieval report](docs/ml/retrieval-report.md) (document search, M4) and
  [investigation report](docs/ml/investigation-report.md) (explanations, M5)
- [Frontend screen map](docs/frontend/screen-map.md)
- [Access control and audit](docs/security/access-control.md)
- [Threat model](docs/security/threat-model.md)
- [Resource usage](docs/operations/resource-usage.md)
- [Decision records](docs/decisions/)
