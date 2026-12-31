import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { EventTimeline, type TimelineLane } from "@/components/charts/event-timeline";
import { timelineTicks } from "@/components/charts/format";
import { Section } from "@/components/page-header";
import { DETECTORS, STATUS, unusualTitle } from "@/lib/alerts";
import type { AlertSummary, Detector, SeriesResponse } from "@/lib/types";

/** The alerts of the charted replay run that overlap the charted time. */
export function alertsWithin(alerts: AlertSummary[], series: SeriesResponse): AlertSummary[] {
  const start = Date.parse(series.start);
  const end = Date.parse(series.end);
  return alerts.filter(
    (a) =>
      a.replay_run_id === series.replay_run_id && Date.parse(a.ended_at) >= start && Date.parse(a.started_at) <= end,
  );
}

/** The same alerts on a timeline, one lane per detector. */
export function AlertTimeline({ alerts, series }: { alerts: AlertSummary[]; series: SeriesResponse }) {
  const start = Date.parse(series.start);
  const end = Date.parse(series.end);
  const lanes: TimelineLane[] = (Object.keys(DETECTORS) as Detector[]).map((detector) => ({
    name: DETECTORS[detector].label,
    tone: "past",
    events: alerts
      .filter((a) => a.detector === detector)
      .map((a) => ({
        from: Date.parse(a.started_at),
        to: Date.parse(a.ended_at),
        label: `${unusualTitle(a.unusual)} (${a.active ? "active" : STATUS[a.status].label.toLowerCase()})`,
        href: `/alerts/${a.id}`,
        tone: a.active ? "alert" : undefined,
      })),
  }));

  return (
    <Section
      title="Alerts"
      description="Over the same time as the trends."
      actions={
        <Link
          href="/alerts"
          className="flex items-center gap-1 rounded-md text-meta text-brand-text outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          All alerts <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      }
    >
      <div className="panel p-5">
        {alerts.length ? (
          <EventTimeline start={start} end={end} lanes={lanes} ticks={timelineTicks(start, end)} />
        ) : (
          <p className="text-muted-foreground">No alerts in this time.</p>
        )}
      </div>
    </Section>
  );
}
