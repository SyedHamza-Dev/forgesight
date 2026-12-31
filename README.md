# ForgeSight

**Anomaly detection on real sensor data, with evidence and an explanation for every alert.**
ForgeSight learns what one normal month of a metro train's air compressor looks like, notices when it
behaves differently, gathers the evidence and suggests what to check. A person makes the decision.

| | |
|---|---|
| **Data** | 1.5 million real readings, 15 sensors and signals, seven months ([MetroPT-3](https://archive.ics.uci.edu/dataset/791/metropt+3+dataset)) |
| **Anomaly detection** | Isolation Forest against a rule baseline, on 20 features per five-minute window |
| **Document search** | Embeddings (`nomic-embed-text`) with a threshold for "not enough evidence" |
| **Explanations** | A small language model (`llama3.2:3b`) on the laptop; code checks every sentence |
| **Evaluation** | Rules written first, test data opened once, a comparison with chance, weak results reported too |
| **Built with** | Python, scikit-learn, pandas, FastAPI, Postgres, Next.js, Ollama, Docker, GitHub Actions |

**[Open the live demo](https://forgesight-two.vercel.app)**: no account needed, look but not change. The free server sleeps when nobody
visits, so the first click can take about a minute.

> It replays a public historical dataset. It is **not** connected to real equipment and cannot control
> anything.

https://github.com/user-attachments/assets/70f00cd1-b600-4419-9086-658c3e229f00

## What it does
**1. It notices.** Two detectors compare every five minutes with a normal February. Three unusual stretches in a row raise an alert, in plain words.

![Alert page: the compressor hardly rested, the oil ran hot and the tank ran low, with a replay of the afternoon](docs/images/alert.png)

**2. It collects evidence, then explains.** Code gathers the measured facts, earlier alerts and
passages from documents. Only then does a small language model, running on the same laptop, suggest
reasons. Code checks every sentence and drops those that cite no evidence or claim certainty.

![Investigation page: what happened, what was measured, and possible reasons marked as written by AI and not verified](docs/images/investigation.png)

**3. A person decides.** They note what they found and create a maintenance ticket. Around this are
sign-in, three roles, access per machine and an audit log.

## The machine learning
**The question:** can one normal month reveal an air leak? Only four failures are reported in the whole
dataset. That is too few to learn from, so the detectors never see one: they learn normal and flag what
differs.

1. **Features.** Every five minutes become 20 numbers, such as the lowest tank pressure, the hottest oil
   and the share of the last hour spent pumping.
2. **Two detectors.** *Isolation Forest*: 100 random trees, where a window that is separated in few cuts
   is unusual. *Rule baseline*: how far the strangest feature lies outside February's middle 99%.
   Without the simple one, nobody could tell whether the model is worth having.
3. **A split by time.** Trained on February, thresholds chosen on March, tested once on April to August.
4. **From scores to alerts.** Three unusual windows in a row raise an alert, so one odd reading does not.

![Alerts of both detectors from April to August, with the four reported leaks in grey](docs/images/test-alerts.png)

Both detectors noticed all four leaks, but none before it began. Alerts placed at random hit all four in
0.9% (Isolation Forest) and 2.0% (rules) of 10,000 simulations. Isolation Forest raised fewer unconfirmed
alerts, 17 against 24, and noticed the same leaks: a small gain for something harder to explain.

**Read it as one story:** [the notebook, with figures](experiments/story.ipynb), from a normal day to
what did not work. Behind it: [data exploration](docs/data/exploration-report.md),
[evaluation protocol](docs/ml/evaluation-protocol.md), [training](docs/ml/validation-report.md) and
[test report](docs/ml/evaluation-report.md).

## What the tests showed
Each part was tested once on data kept aside, under rules written beforehand. Nothing was tuned
afterwards.

| Part | Result | What it means |
|---|---|---|
| Detectors ([report](docs/ml/evaluation-report.md)) | Both noticed 4 of 4 reported air leaks, 0 of 4 before they began; 0.19 and 0.14 unconfirmed alerts a day | Useful for noticing, not for predicting. Isolation Forest noticed no more leaks than the simple rules. |
| Document search ([report](docs/ml/retrieval-report.md)) | Right section in the first three for 11 of 13 questions; 12 of 17 answer-or-refuse decisions right | A passage is a place to read, not proof. |
| Explanations ([report](docs/ml/investigation-report.md)) | 115 of 115 sentences cited existing evidence; all important evidence cited in 8 of 10 cases | The model mostly repeats the facts and suggests an air leak in every case. Read the evidence first. |

## How it is built
```text
dataset -> replayer -> API (FastAPI) -> Postgres -> worker: readings, detectors, explanations
                           ^                                        |
                    web app (Next.js)                       Ollama (optional, local)
```

One backend, one worker, one database, one web app. Some choices worth a look:

- **Everything runs in Docker.** One command builds and starts the database, the API, the worker and the
  web app ([compose file](compose.yaml)). The models are trained in a container of their own, so another
  computer gets the same environment, and scikit-learn stays out of the app.
- **Nothing is counted twice.** A reading sent again is stored once, and a full replay raises exactly
  the alerts of the evaluation ([event contract](docs/architecture/event-contract.md)).
- **The model that was tested is the model that runs.** The trained forest is stored as JSON, not as a
  pickle, and the same code scores it in the experiments and in the worker ([ADR-0011](docs/decisions/ADR-0011-model-files-and-inference.md)).
- **The language model has no power.** It reads evidence and writes sentences; it calls no tools and
  changes nothing ([ADR-0013](docs/decisions/ADR-0013-local-language-model.md)).
- **Security from the first milestone:** a restricted database account, permissions checked in the API,
  failed attempts in the audit log ([threat model](docs/security/threat-model.md)).
- **Left out on purpose:** Kafka, LangGraph and Kubernetes, because nothing here needs them
  ([ADR-0014](docs/decisions/ADR-0014-no-kafka-mcp-optional.md),
  [ADR-0015](docs/decisions/ADR-0015-no-langgraph.md)).

Every push runs the backend tests, the browser tests and the linters
([workflow](.github/workflows/ci.yml)).

## Run it
Needs Git and Docker Desktop. The app takes about 500 MB of RAM besides Docker itself.

```bash
cp .env.example .env     # PowerShell: Copy-Item .env.example .env; then replace both placeholder passwords
docker compose --profile app up -d --build --wait             # database, tables, API, worker, web app
docker compose exec api python -m app.cli create-admin        # prompts for email, name and password
docker compose exec api python -m app.cli import-documents    # the demonstration documents
```

Open http://localhost:3000 and sign in. The first build takes a few minutes. After changing code,
run the `up` line again. `docker compose --profile app stop` stops everything and keeps the data.

**Watch a real air leak.** Keep the start page open and run this; it needs no download:

```bash
docker compose exec api python -m app.cli demo
```

It replays the afternoon of 15 July 2020 in three and a half minutes. The compressor fills the air
tank, stops, and fills it again. Then the leak begins: the compressor no longer stops, the tank no
longer fills, and an alert appears. The replayed data is from 2020; nothing is connected to a real
machine.

**Optional, the language models.** Install [Ollama](https://ollama.com) (free, runs on your own
machine, outside Docker) and pull two models:

```bash
ollama pull nomic-embed-text   # 274 MB, document search by meaning; then run import-documents again
ollama pull llama3.2:3b        # 2 GB, explanations; about 3 GB of RAM while one is written
```

Without them, document search uses keywords only
([ADR-0012](docs/decisions/ADR-0012-embeddings-ollama-plain-vectors.md)) and an investigation
shows its evidence without an explanation
([ADR-0013](docs/decisions/ADR-0013-local-language-model.md)). On Linux, Ollama must listen on an
address Docker can reach (`OLLAMA_HOST`); with Docker Desktop on Windows it works as installed.

To replay all seven months, change the code or run the tests, see
[Development](docs/development.md), which also has a troubleshooting list.

## Limits
- One compressor on one train, February to August 2020. About 18% of the period has no data.
- Only four failures are reported, all air leaks. That is too few for statistical claims, and nothing
  here shows that the method works on another machine.
- The seven documents it searches were written for this project, not by a manufacturer.
- It runs on one computer. What a shared deployment would still need is listed in the
  [threat model](docs/security/threat-model.md).

## Data
MetroPT-3 by Davari, Veloso, Ribeiro and Gama, UCI Machine Learning Repository, CC BY 4.0. What was
found in it: [exploration report](docs/data/exploration-report.md). The dataset is downloaded, not part
of this repository, except for two excerpts of one afternoon: averages for the sign-in page and 2,772
unchanged rows for the demonstration.

## Documents
- **System:** [overview](docs/architecture/system-overview.md),
  [event contract](docs/architecture/event-contract.md), [screens](docs/frontend/screen-map.md),
  [decision records](docs/decisions/), [resource usage](docs/operations/resource-usage.md)
- **Data and evaluation:** [exploration plan](docs/data/dataset-exploration-plan.md),
  [protocol](docs/ml/evaluation-protocol.md), [validation report](docs/ml/validation-report.md) and the
  three reports above
- **Security:** [threat model](docs/security/threat-model.md),
  [access control](docs/security/access-control.md),
  [regulatory notes](docs/security/regulatory-notes.md)
- **How it was planned:** [blueprint](docs/blueprint.md) (the original vision; decision records take
  precedence), [milestones](docs/milestones.md), [requirements](docs/requirements.md) and the
  [plan of each milestone](docs/plans/)

## Licence
The code is under the [MIT licence](LICENSE): use it, change it, keep the notice. The dataset and the two
excerpts from it stay under CC BY 4.0, so name its authors when you use them.
