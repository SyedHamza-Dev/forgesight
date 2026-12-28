import Link from "next/link";

import { EventTimeline, type TimelineLane } from "@/components/charts/event-timeline";
import { formatTick } from "@/components/charts/format";
import { timeTicks } from "@/components/charts/scale";
import { DETECTORS, STATUS } from "@/lib/alerts";
import type { AlertSummary, Detector, SeriesResponse } from "@/lib/types";

/** Alerts of the charted replay run over the charted range, one lane per detector. */
export function AlertTimeline({ alerts, series }: { alerts: AlertSummary[]; series: SeriesResponse }) {
  const start = Date.parse(series.start);
  const end = Date.parse(series.end);
  const shown = alerts.filter(
    (a) =>
      a.replay_run_id === series.replay_run_id && Date.parse(a.ended_at) >= start && Date.parse(a.started_at) <= end,
  );
  const lanes: TimelineLane[] = (Object.keys(DETECTORS) as Detector[]).map((detector) => ({
    name: DETECTORS[detector].label,
    tone: "alert",
    events: shown
      .filter((a) => a.detector === detector)
      .map((a) => ({
        // Clipped to the range, so an alert that began earlier still shows at the left edge.
        from: Math.max(Date.parse(a.started_at), start),
        to: Math.min(Date.parse(a.ended_at), end),
        label: `Alert ${a.id}, ${STATUS[a.status].label.toLowerCase()}${a.active ? ", active" : ""}`,
        href: `/alerts/${a.id}`,
      })),
  }));
  const ticks = timeTicks(start, end).map((t) => ({ t, label: formatTick(t, end - start) }));

  return (
    <section className="space-y-3" aria-label="Alerts">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold">Alerts</h2>
          <p className="text-xs text-muted-foreground">
            Over the same dataset time as the trends. Select an alert to open it.
          </p>
        </div>
        <Link href="/alerts" className="text-xs underline underline-offset-2">
          All alerts
        </Link>
      </div>
      <div className="rounded-md border bg-background p-4">
        {shown.length ? (
          <EventTimeline start={start} end={end} lanes={lanes} ticks={ticks} />
        ) : (
          <p className="text-sm text-muted-foreground">No alerts in this period.</p>
        )}
      </div>
    </section>
  );
}
