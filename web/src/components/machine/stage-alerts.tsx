import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { formatClock } from "@/components/timestamp";
import type { AlertSummary } from "@/lib/types";

import type { Shade } from "./stage-strip";

/** Alerts as shaded periods on the stage's timeline; where two overlap, they become one. */
export function alertShade(alerts: AlertSummary[]): Shade[] {
  const merged: Shade[] = [];
  for (const alert of [...alerts].sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at))) {
    const from = Date.parse(alert.started_at);
    const to = alert.active ? null : Date.parse(alert.ended_at);
    const before = merged[merged.length - 1];
    if (before && (before.to === null || from <= before.to)) {
      before.to = before.to === null || to === null ? null : Math.max(before.to, to);
    } else {
      merged.push({ from, to, label: "Alert" });
    }
  }
  return merged;
}

/** On the glass while an alert is active: the way to it. Red is kept for this. */
export function ActiveAlert({ alerts }: { alerts: AlertSummary[] }) {
  const active = alerts.filter((a) => a.active);
  if (active.length === 0) return null;
  const first = active.reduce((a, b) => (Date.parse(b.started_at) < Date.parse(a.started_at) ? b : a));
  return (
    <Link
      href={`/alerts/${first.id}`}
      className="flex h-6 animate-rise items-center gap-1.5 rounded-full bg-critical pr-1.5 pl-2.5 text-xs font-medium whitespace-nowrap text-white outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-air/60"
    >
      <span className="size-1.5 animate-beat rounded-full bg-white text-white" aria-hidden />
      Alert since {formatClock(first.started_at)}
      <ChevronRight className="size-3.5" aria-hidden />
    </Link>
  );
}
