import { Clock, Database, SearchX } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { AutoRefresh } from "@/components/auto-refresh";
import { FeedStatus } from "@/components/feed-status";
import { PageHeader } from "@/components/page-header";
import { Reading } from "@/components/reading";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Timestamp } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DATASET_CITATION,
  DATASET_URL,
  MOTOR_CURRENT,
  OIL_TEMPERATURE,
  PRESSURES,
  SIGNALS,
  type Measurement,
} from "@/lib/sensors";
import { NotFound, serverApi } from "@/lib/server/session";
import type { AlertSummary, LatestReading, MachineSummary, SeriesResponse } from "@/lib/types";

import { AlertTimeline } from "./alert-timeline";
import { type RangeKey, RANGES, Trends, parseRange } from "./trends";

// New readings appear without a reload; the API is asked again at this interval.
const REFRESH_SECONDS = 10;
// The timeline shows at most this many of the latest run's newest alerts (the API's maximum).
const TIMELINE_ALERTS = 200;

export const metadata: Metadata = { title: "Machine" };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3" aria-label={title}>
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Readings({ items, latest }: { items: Measurement[]; latest: LatestReading }) {
  return (
    <div className="grid grid-cols-2 gap-4 rounded-md border bg-background p-4 shadow-xs sm:grid-cols-3 lg:grid-cols-5">
      {items.map((m) => (
        <div key={m.key} title={m.description}>
          <Reading label={m.label} value={latest.readings[m.key] ?? null} unit={m.unit} digits={m.digits} />
        </div>
      ))}
    </div>
  );
}

function Signals({ latest }: { latest: LatestReading }) {
  return (
    <ul className="grid gap-px overflow-hidden rounded-md border bg-border shadow-xs sm:grid-cols-2">
      {SIGNALS.map((s) => {
        const active = latest.signals[s.key];
        return (
          <li key={s.key} className="flex items-start justify-between gap-3 bg-background px-4 py-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-medium">{s.label}</p>
              <p className="text-xs text-muted-foreground">{s.description}</p>
            </div>
            <Badge variant={active ? "brand" : "neutral"}>{active ? "Active" : "Inactive"}</Badge>
          </li>
        );
      })}
    </ul>
  );
}

function NoReadings() {
  return (
    <div className="rounded-md border border-dashed border-border-strong">
      <EmptyState
        icon={Database}
        title="No readings yet"
        description={
          <>
            Readings appear here once the dataset is replayed. With the API and the worker running,
            run <code className="numeric">uv run python -m app.replayer</code> from{" "}
            <code className="numeric">backend/</code> (see the README).
          </>
        }
      />
    </div>
  );
}

function MachineNotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="Machine not found"
      description="This machine does not exist, or it is not assigned to you."
    />
  );
}

async function MachineDetail({ id, range }: { id: string; range: RangeKey }) {
  const machines = await serverApi<MachineSummary[]>("/machines");
  const machine = machines.find((m) => m.id === id);
  if (!machine) return <MachineNotFound />;

  const path = `/machines/${encodeURIComponent(id)}`;
  let latest: LatestReading | null;
  let series: SeriesResponse | null;
  let alerts: AlertSummary[];
  try {
    [latest, series, alerts] = await Promise.all([
      serverApi<LatestReading | null>(`${path}/latest`),
      serverApi<SeriesResponse | null>(`${path}/series?hours=${RANGES[range].hours}`),
      serverApi<AlertSummary[]>(`/alerts?machine_id=${encodeURIComponent(id)}&limit=${TIMELINE_ALERTS}`),
    ]);
  } catch (error) {
    // The assignment can be removed between the two requests.
    if (error instanceof NotFound) return <MachineNotFound />;
    throw error;
  }

  return (
    <div className="space-y-6">
      <AutoRefresh seconds={REFRESH_SECONDS} />
      <PageHeader
        title={machine.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="numeric">{machine.id}</span>
            <FeedStatus lastReceivedAt={machine.last_received_at} stale={latest?.stale ?? machine.stale} />
          </span>
        }
      />
      {latest === null ? (
        <NoReadings />
      ) : (
        <>
          {latest.stale ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-subtle px-4 py-3 text-sm text-warning-text"
            >
              <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>
                No new readings for more than 2 minutes. The replay may have finished or stopped; the
                values below are the last ones received.
              </p>
            </div>
          ) : null}
          <p className="text-meta text-muted-foreground">
            Latest reading at dataset time <Timestamp value={latest.event_time} />, received{" "}
            <Timestamp value={latest.received_at} />. The dataset has no time zone; its times are
            shown as UTC.
          </p>
          <Section title="Pressures">
            <Readings items={PRESSURES} latest={latest} />
          </Section>
          <Section title="Motor and oil">
            <Readings items={[MOTOR_CURRENT, OIL_TEMPERATURE]} latest={latest} />
          </Section>
          {series ? <Trends machineId={machine.id} series={series} range={range} /> : null}
          {series ? <AlertTimeline alerts={alerts} series={series} /> : null}
          <Section title="Digital signals">
            <Signals latest={latest} />
          </Section>
          <p className="text-xs text-muted-foreground">
            Replay run <span className="numeric">{latest.replay_run_id}</span>. Data:{" "}
            <a href={DATASET_URL} className="underline underline-offset-2" target="_blank" rel="noreferrer">
              {DATASET_CITATION}
            </a>
            .
          </p>
        </>
      )}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading machine">
      <Skeleton className="h-12 w-64" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export default async function MachinePage({ params, searchParams }: PageProps<"/machines/[id]">) {
  const { id } = await params;
  const range = parseRange((await searchParams).range);
  return (
    <PageContainer>
      <Suspense fallback={<DetailSkeleton />}>
        <MachineDetail id={id} range={range} />
      </Suspense>
    </PageContainer>
  );
}
