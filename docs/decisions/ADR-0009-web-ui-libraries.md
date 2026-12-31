# ADR-0009: Web UI libraries
Status: Accepted (2026-12-26)

**Decision.**
- **Next.js (App Router) with TypeScript.** Server Components read the API with the session
  cookie on the server, and the `/api` proxy keeps the web app and the API on one origin (ADR-0008).
- **Tailwind CSS with design tokens** in `globals.css` (colour, type, radius, shadow, chart series).
- **shadcn/ui on Radix.** The component source is copied into `src/components/ui/` and edited to
  the tokens, so it is not a black-box dependency. Radix provides keyboard and screen-reader
  behaviour for menus, dialogs and selects.
- **Lucide** icons.
- **Recharts** for time-series charts (sensor readings from M2), rendered in the browser only.
- **React Hook Form with Zod** for forms. The schemas repeat the API's limits, so most mistakes
  are caught before a request; the API still validates everything.
- **sonner** for short confirmations after an action.
- **Playwright** for browser tests against the real API and a throwaway database (`web/e2e`).

**Why.** Each library covers one need the screens have now. The same stack is widely used, so it is
documented and easy to explain. Accessible behaviour comes from Radix instead of custom code.

**Not chosen.**
- A full component kit such as MUI or Ant Design: heavier, and its look is harder to change.
- A client data-fetching library (TanStack Query, SWR): Server Components load the data and
  `router.refresh()` reloads it after a change, so there is no client cache to manage yet.
- Motion (animation library): no screen needs more than CSS transitions. Revisit if one does.
- Jest or Vitest component tests: the risky parts are the flows across the web app and the API,
  which the Playwright tests cover. Unit tests are added where logic grows on its own.

**Update (M8, 2026-12-30).** The screens were redesigned (`docs/plans/m8.md`) with the same
libraries. The typeface is Archivo instead of IBM Plex, loaded through `next/font`: it comes in
several widths, so headings and readouts can be set wider without a second typeface. The machine
is our own SVG (`src/components/machine/`), drawn from the readings; the replay is one
`requestAnimationFrame` loop. An animation library is still not needed.

**Open.** A dark theme is not planned; the tokens allow it later.
