# Cross-cutting requirements

These apply to every milestone. Added 2026-12-25.

## Laptop (16 GB RAM)
- Docker Compose profiles; only the services the current work needs are started.
- The dataset is read in chunks, never loaded whole into memory.
- Ollama is optional: the application works without it and still shows the evidence.

## ML evaluation
- A rule-based baseline and Isolation Forest are compared.
- Reported: detected failure events, false alarms per day, detection lead time,
  wherever the dataset supports them.

## Documents for retrieval
- The first version uses demonstration maintenance documents written for this project,
  labelled as such in the files and in the UI.

## Frontend
- A core part of the product, built with each milestone: telemetry charts, anomaly
  timelines, investigation workspace, citations, tickets, audit views.

## AI output
- Observed evidence, model-generated anomaly scores and hypotheses are kept distinct.
- An unverified equipment fault is never presented as a confirmed diagnosis.

## Data
- MetroPT-3 attribution and limitations are documented (see
  `data/dataset-exploration-plan.md`).

## Priorities
Correctness, maintainability and demonstrable functionality over more technologies.
Every major component must be explainable in plain words.
