# ADR-0010: Readings in a plain Postgres table; the machine page polls
Status: Accepted (2026-12-26)

**Context.** M2 stores one row per replayed reading (about every 10 s of dataset time) and shows
the latest values and trend charts in the web app. February and March alone are 445,298 rows;
the whole dataset is about 1.5 million. Time-series extensions (TimescaleDB) and push updates
(server-sent events, WebSockets) are common choices for this kind of data.

**Decision.**
- Readings go in an ordinary Postgres table, `readings`, with the idempotency key
  (machine, replay run, event time) as primary key and an index on (machine, received time).
  Charts are downsampled in SQL with `date_bin` and `min` / `max` / `avg` per bucket.
- The machine page re-renders every 10 seconds while the tab is visible (`router.refresh()`);
  there is no push channel.

**Why.**
- Measured on 445,298 rows (2026-12-26, laptop): latest replay run 3 ms, a two-month chart with
  300 buckets 77 ms, a one-day chart 2 ms. That is fast enough, and needs no extension in the
  database image (ADR-0007).
- Data arrives at most every few seconds and a person reads a chart; a 10-second delay is
  invisible in a replay. Polling reuses the normal page request, its session check and its
  machine scoping, with no extra connection type to secure.

**Revisit when.**
- A chart query over the full dataset takes more than about a second, or more machines are added:
  consider a summary table per time bucket, or TimescaleDB with a new ADR.
- Alerts (M3) need to reach a user within seconds: consider server-sent events for alerts only.

**Update (M8, 2026-12-31).** While readings arrive, an open page now also asks once a second for the
readings it does not have yet (`GET /machines/{id}/readings?after=`), so that the picture of the
machine moves with them (`docs/plans/m8.md`). This is still polling, and the reasons above still
hold: the worker stores what arrived about once a second, so a push channel would bring nothing
sooner. One request takes about 20 ms (median of 40, laptop, 400,000 stored readings, while a
replay runs). When no readings arrive, the page asks every 10 seconds as before. Reconsider when
many people keep pages open at the same time.
