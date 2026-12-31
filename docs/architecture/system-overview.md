# System overview

```text
Replayer (CLI) --HTTP, ingest key--> API (FastAPI) --publisher interface--> inbox table
                                      ^        |                                |
Browser --> Web (Next.js) --/api/*----+        v                                v
                                          PostgreSQL <------------------- Worker
                                      |                    (store, detect, alerts, explanations)
                                      |                                         |
                                      +---- questions ---> Ollama <--- evidence-+
                                                    (local, optional)
```

## Processes
- **web**: Next.js. Shows and never decides: the API enforces every permission. The browser talks
  only to it; it forwards `/api/*`, so the session cookie stays first-party (ADR-0008).
- **api**: HTTP, sign-in, permissions, audit, search in documents.
- **worker**: same code as the API, separate process. Moves readings from the inbox into their
  table, scores each finished 5-minute window, opens and closes alerts, and writes the explanations
  of investigations one at a time. Jobs are taken from Postgres with `FOR UPDATE SKIP LOCKED`.
- **replayer** and **demo**: command-line programs that read the dataset, or an excerpt of it, and
  send it like a machine would.
- **PostgreSQL**: everything that is stored, including the vectors for search by meaning (plain
  arrays, ADR-0012). The API and the worker use a role that cannot change the tables or the audit log.
- **Ollama**: two small language models on the same computer, outside Docker. Without it search uses
  keywords and an investigation shows its evidence without an explanation.

An open page asks for new readings once a second while they arrive (ADR-0010).

## Modules
`identity`, `audit`, `assets`, `telemetry`, `detection`, `alerts`, `knowledge`, `investigations`,
`tickets`, `overview` in `backend/app/modules/`. Each owns its tables; some read another's directly
where a query needs both, for example `alerts` reads the stored readings.

## Folders
```text
backend/       API, worker, command line, migrations, tests, models, demonstration documents
web/           pages, components, browser tests
experiments/   dataset exploration, training and evaluation; its own Python project
docs/          plans, decisions, reports
data/          the downloaded dataset (not in Git)
compose.yaml   database, migrations, API, worker, web
```

## From a reading to a ticket
1. Readings arrive through `POST /ingest/events` and wait in the inbox; the worker checks and stores
   them. A reading that is sent twice is stored once.
2. Both detectors score each 5-minute window against February. Three unusual windows in a row open
   an alert (`docs/ml/evaluation-protocol.md`).
3. A person starts an investigation. Code collects the evidence, checks it and records what is
   missing (ADR-0005). The package never changes afterwards.
4. The language model explains that package. Code drops every sentence that cites nothing, cites
   something that is not there, or claims certainty. This does not prove a sentence right, so the
   page shows what it rests on and says that nobody checked it.
5. A person decides, and may write a ticket. Nothing generated is copied into it.

Memory use was measured, not estimated: [resource usage](../operations/resource-usage.md).
