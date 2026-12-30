# System overview

```text
Replayer (CLI) --HTTP--> API (FastAPI) --publisher interface--> inbox table
                              |                                     |
Next.js web <--REST / SSE-----+                                     v
                              |                                  Worker
                         tool layer  <---- MCP (optional)     (ingest, detect,
                              |                              alerts, doc jobs)
                         PostgreSQL + pgvector  <-------------------+
                              ^
                 Ollama (local, explanation only)
```

## Processes
- **api**: HTTP, authentication, authorization, audit.
- **worker**: same codebase, separate process. Takes jobs from Postgres with `FOR UPDATE SKIP LOCKED`.
- **web**: Next.js. Holds no business rules; the API enforces every permission.
- **replayer**: CLI that reads the dataset and posts events with a service credential.

## Modules
`identity`, `audit`, `assets`, `telemetry`, `detection`, `alerts`, `knowledge`,
`investigations`, `tickets`. A module calls another module's service functions, not its tables.

## Proposed layout
```text
backend/{app/modules, app/worker, app/mcp, migrations, tests}
web/
replayer/
experiments/
compose.yaml   (database, migrations, API, worker, web; Ollama stays outside)
docs/
data/          (git-ignored)
```

## Investigation flow
1. Check the caller's permission for the machine.
2. Code collects evidence: readings around the alert, alert history, model output and version, manual passages.
3. Code validates it (time range, freshness, gaps) and records what is missing.
4. The LLM explains that evidence package and cites evidence IDs.
5. Code rejects citations to IDs that are not in the package. This does not prove the text is
   correct, so the UI shows evidence beside the explanation.
6. A person decides whether to create a ticket.

If the LLM is unavailable, the evidence is still shown.

## Local resource plan
Machine: Intel i5-1245U, 16 GB RAM, Intel Iris Xe (no discrete GPU). Plan for CPU inference.
Figures below are estimates, not measurements.

| Item | Estimate |
|---|---|
| Windows, editor, browser | 6-8 GB |
| Postgres, API, worker | about 1 GB |
| Next.js dev server | 1-1.5 GB |
| Ollama, 3-4B quantized model (only when investigating) | 3-5 GB |

Limit WSL2 memory for Docker. Measure at M1 and again at M4. Model choice follows a benchmark.
