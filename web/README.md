# ForgeSight web app

Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui (Radix), Recharts.
Setup and checks are in the [repository README](../README.md).

- `src/app/globals.css`: design tokens (colour, type, radius, shadow, chart series).
- `src/components/ui/`: shadcn/ui components, adjusted to the tokens.
- `src/components/`: ForgeSight components (banner, states, page header, charts).
- `/design`: the design system preview. Development only; it returns 404 in production.

Every screen shows that the data is a replay of the public MetroPT-3 dataset, not live equipment.
