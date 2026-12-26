# ForgeSight web app

Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui (Radix), Recharts.
Setup and checks are in the [repository README](../README.md).

- `src/app/globals.css`: design tokens (colour, type, radius, shadow, chart series).
- `src/components/ui/`: shadcn/ui components, adjusted to the tokens.
- `src/components/`: ForgeSight components (banner, states, page header, charts).
- `src/proxy.ts`, `src/lib/server/session.ts`: send signed-out visitors to `/login`; check the
  session with the backend on every page load.
- `src/lib/api.ts`: browser API client (`/api/*`, CSRF header, sends you to login when the session ends).
- `src/components/shell/`: app shell with a role-aware sidebar.
- `e2e/`: Playwright browser tests (`npm run test:e2e`), run against the real API and a throwaway
  database started by `backend/scripts/e2e_server.py`.
- `/design`: the design system preview. Development only; it returns 404 in production.

Every screen shows that the data is a replay of the public MetroPT-3 dataset, not live equipment.
