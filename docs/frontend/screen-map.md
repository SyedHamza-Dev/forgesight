# Frontend screen map

Next.js + TypeScript. Component and chart libraries are chosen at M1 in an ADR.

```text
/login
/                         Overview (M8; redirects to /machines before that)
/machines                 Fleet list                               M2
/machines/[id]            Readings, charts, alert timeline         M2, M3
/alerts, /alerts/[id]     Lifecycle, supporting readings           M3
/knowledge, /knowledge/[id]  Documents, processing status, passages M4
/investigations/[id]      Evidence, explanation, missing data      M5
/tickets, /tickets/[id]   Tickets and history                      M5
/admin/users              Users, roles, machine assignment         M1
/admin/audit              Audit log                                M1
/admin/health             Ingestion and worker health              M7
```

## Every screen
- Banner: "Replayed historical data (MetroPT-3). Not live equipment."
- Loading, empty, error, stale and forbidden states.
- Units on every value; event time and data freshness visible.
- Keyboard usable, labelled forms.

## Investigation workspace
Three visually separate blocks: **observed facts** (readings, events), **model estimate**
(score, threshold, version), **AI explanation** (labelled as generated, with citations).
A missing-evidence list is always shown. "Create ticket" is a button a person presses.

One compressor is real dataset equipment. No invented second machine is added to fill the fleet page.
