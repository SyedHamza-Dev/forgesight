"use client";

import { ChartCard } from "@/components/charts/chart-card";
import { EventTimeline } from "@/components/charts/event-timeline";
import { type Series, TimeSeriesChart } from "@/components/charts/time-series-chart";
import { EmptyState, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import { SAMPLE_BANDS, SAMPLE_SERIES, TIMELINE } from "./sample-data";

const PRESSURE: Series[] = [{ key: "pressure", name: "Reservoir", color: "var(--series-1)" }];
const TWO_SENSORS: Series[] = [
  { key: "pressure", name: "TP2", color: "var(--series-1)" },
  { key: "tp3", name: "TP3", color: "var(--series-2)" },
];
const SCORE: Series[] = [{ key: "score", name: "Score", color: "var(--series-1)" }];
const MULTIPLES = [
  { key: "pressure", title: "Reservoir pressure", unit: "bar", digits: 1 },
  { key: "current", title: "Motor current", unit: "A", digits: 1 },
  { key: "oil", title: "Oil temperature", unit: "°C", digits: 0 },
] as const;

const GAP_NOTE = "The break is a period with no readings. Lines are never drawn across missing data.";

export function ChartDemos() {
  return (
    <div className="space-y-4">
      <ChartCard
        title="Reservoir pressure"
        unit="bar"
        series={PRESSURE}
        data={SAMPLE_SERIES}
        digits={2}
        meta={<span className="numeric text-xs text-muted-foreground">1 reading / min</span>}
        note={GAP_NOTE}
      >
        <TimeSeriesChart
          data={SAMPLE_SERIES}
          series={PRESSURE}
          unit="bar"
          digits={1}
          label="Sample reservoir pressure over four hours, with a gap and a faster pressure drop at the end."
        />
      </ChartCard>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="rounded-md border bg-background" aria-label="Small multiples">
          <header className="border-b px-4 py-2.5">
            <h3 className="text-sm font-medium">Small multiples</h3>
            <p className="text-xs text-muted-foreground">
              Different units get their own chart on a shared time axis, never a second y-axis.
            </p>
          </header>
          <div className="divide-y">
            {MULTIPLES.map((m, i) => (
              <div key={m.key} className="px-2 pt-2 pb-1">
                <p className="px-2 text-xs text-muted-foreground">
                  {m.title} <span className="opacity-70">({m.unit})</span>
                </p>
                <TimeSeriesChart
                  data={SAMPLE_SERIES}
                  series={[{ key: m.key, name: m.title, color: "var(--series-1)" }]}
                  unit={m.unit}
                  digits={m.digits}
                  height={i === MULTIPLES.length - 1 ? 112 : 88}
                  showXAxis={i === MULTIPLES.length - 1}
                  syncId="multiples"
                  label={`Sample ${m.title.toLowerCase()} in ${m.unit}`}
                />
              </div>
            ))}
          </div>
        </section>

        <div className="space-y-4">
          <ChartCard title="Two sensors, same unit" unit="bar" series={TWO_SENSORS} data={SAMPLE_SERIES} digits={2}>
            <TimeSeriesChart
              data={SAMPLE_SERIES}
              series={TWO_SENSORS}
              unit="bar"
              digits={1}
              height={168}
              label="Sample TP2 and TP3 pressure on one axis"
            />
          </ChartCard>

          <ChartCard
            title="Anomaly score"
            unit=""
            series={SCORE}
            data={SAMPLE_SERIES}
            digits={2}
            meta={<span className="numeric text-xs text-muted-foreground">isolation-forest v1</span>}
            note="Shaded windows are named below the chart and in the tooltip; colour alone never marks an alert."
          >
            <TimeSeriesChart
              data={SAMPLE_SERIES}
              series={SCORE}
              unit=""
              digits={2}
              height={168}
              domain={[0, 1]}
              threshold={{ value: 0.8, label: "Threshold" }}
              bands={SAMPLE_BANDS}
              label="Sample anomaly score rising above the 0.80 threshold, with an alert window and a reported failure window"
            />
          </ChartCard>
        </div>
      </div>

      <section className="rounded-md border bg-background" aria-label="Event timeline">
        <header className="flex flex-wrap items-center gap-3 border-b px-4 py-2.5">
          <h3 className="text-sm font-medium">Event timeline</h3>
          <Badge variant="neutral">Feb to Aug</Badge>
          <p className="ml-auto text-xs text-muted-foreground">Hover or focus a window for its times.</p>
        </header>
        <div className="p-4">
          <EventTimeline {...TIMELINE} />
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          {
            title: "Loading",
            body: (
              <div className="flex h-40 items-end gap-1.5 px-4 pb-4">
                {[40, 55, 48, 62, 58, 70, 64, 52, 60, 45, 50, 66].map((h, i) => (
                  <Skeleton key={i} className="flex-1 bg-accent" style={{ height: `${h}%` }} />
                ))}
              </div>
            ),
          },
          {
            title: "No data in range",
            body: (
              <EmptyState
                title="No readings in this range"
                description="The replay has not reached this period yet."
                className="h-40 py-0"
              />
            ),
          },
          {
            title: "Failed",
            body: (
              <ErrorState
                title="Could not load readings"
                requestId="50c5a7d4ad354a369cf2d59a85c90c74"
                action={<Button variant="outline" size="sm">Try again</Button>}
                className="h-40 py-0"
              />
            ),
          },
        ].map((s) => (
          <div key={s.title} className="overflow-hidden rounded-md border bg-background">
            <p className="border-b bg-subtle px-3 py-1.5 text-xs text-muted-foreground">{s.title}</p>
            {s.body}
          </div>
        ))}
      </div>
    </div>
  );
}
