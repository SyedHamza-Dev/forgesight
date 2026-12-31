# ADR-0015: No LangGraph; the investigation workflow is plain code
Status: Accepted (2026-12-30)

**Context.** The first plan proposed LangGraph if it gives real control over a multi-step workflow,
and `docs/milestones.md` asked for a decision at M5 about two of its features: steps that wait for
a person, and runs that resume after a failure. M5 is now built, so the need can be judged on
working code. LangGraph itself was not tried; this compares its features with what the code needs.

**Decision.** LangGraph is not used, and neither is another agent framework.

**Why.**
- The steps are fixed: code collects the evidence, the model writes once (with one retry), code
  checks every sentence. The model never chooses a step or calls a tool (ADR-0005), so there is no
  graph to manage.
- Resuming exists already: the job is a Postgres row, taken with `FOR UPDATE SKIP LOCKED`; one
  left running for 15 minutes by a stopped worker is taken again, twice at most
  (`investigations/jobs.py`). The evidence is stored first and never collected again.
- Waiting for a person needs no paused run: the investigation ends, and creating a ticket is a
  separate action a person takes later, with its own permission check and audit entry.
- A framework would add a dependency and a second place where state lives, next to Postgres.

**Consequences.** Each step is an ordinary function with ordinary tests. The project shows no
experience with an agent framework, and must not claim any.

**Revisit when.** The model has to choose between tools, a run needs several model calls that
depend on each other, or a run must stop halfway for a person's answer.
