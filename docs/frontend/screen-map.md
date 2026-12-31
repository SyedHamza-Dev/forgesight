# Frontend screen map

Next.js + TypeScript. Libraries: ADR-0009. Look and wording of every screen: `docs/plans/m8.md`;
its parts are shown on `/design` (development only).

```text
/login
/                         Overview: what needs a person now      M8
/machines                 Fleet list                               M2
/machines/[id]            Readings, charts, alert timeline         M2, M3
/alerts, /alerts/[id]     Lifecycle, supporting readings           M3
/knowledge, /knowledge/[id]  Search, documents, passages         M4
/investigations/[id]      Evidence, explanation, missing data      M5
/tickets, /tickets/[id]   Tickets and history                      M5
/admin/users              Users, roles, machine assignment         M1
/admin/audit              Audit log                                M1
```

## Every screen
- Notice: "Replayed historical data (MetroPT-3). Not live equipment." In the menu, on a phone in
  the top bar.
- The page's heading says what matters in a plain sentence; detail is one click away.
- Loading, empty, error, stale and forbidden states.
- Units on every value; event time and data freshness visible.
- Keyboard usable, labelled forms. Works on a phone. With reduced motion nothing plays by itself.
- One replay run at a time: the one receiving readings now, otherwise the one that reaches furthest
  into the dataset.
- While readings arrive, the machine on the overview and on its own page follows them without a
  reload. Otherwise it stands still, unless someone plays the past.

## Investigation workspace
Three visually separate blocks: **observed facts** (readings, events), **model estimate**
(score, threshold, version), **AI explanation** (labelled "Written by AI, not verified", each
sentence with its sources by name, which open in place). The page starts with the answer so far and
what was measured; the full evidence and the model's summary are folded. What could not be collected
is always shown beside the measurements. "Create ticket" is a button a person presses.

One compressor is real dataset equipment. No invented second machine is added to fill the machines page.
