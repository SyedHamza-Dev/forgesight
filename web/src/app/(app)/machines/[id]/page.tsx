import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { AutoRefresh } from "@/components/auto-refresh";
import type { Band } from "@/components/charts/time-series-chart";
import { NoReadings } from "@/components/empty-machine";
import { FeedStatus } from "@/components/feed-status";
import { Fold } from "@/components/fold";
import { framesFrom } from "@/components/machine/frames";
import { MachineExplorer } from "@/components/machine/machine-explorer";
import { PARTS } from "@/components/machine/parts";
import { ActiveAlert, alertShade } from "@/components/machine/stage-alerts";
import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Timestamp } from "@/components/timestamp";
import { Skeleton } from "@/components/ui/skeleton";
import { DATASET_CITATION, DATASET_URL, SENSORS } from "@/lib/sensors";
import { NotFound, serverApi } from "@/lib/server/session";
import type { AlertSummary, February, LatestReading, MachineSummary, SeriesResponse } from "@/lib/types";

import { AlertTimeline, alertsWithin } from "./alert-timeline";
import { type RangeKey, RANGES, Trends, parseRange } from "./trends";

// The charts and alerts follow without a reload; the API is asked again at this interval. While
// readings arrive, the machine itself asks every second (components/machine/use-arriving.ts).
const REFRESH_SECONDS = 10;
// The timeline shows at most this many of the run's newest alerts (the API's maximum).
const TIMELINE_ALERTS = 200;
// The stage replays six hours, one frame per minute: enough to see the compressor's cycles. While
// readings arrive it keeps to the last hour, in which every single reading counts.
const STAGE = { idle: { hours: 6, buckets: 360 }, receiving: { hours: 1, buckets: 300 } };

export const metadata: Metadata = { title: "Machine" };

function MachineNotFound() {
  return (
    <div className="panel">
      <EmptyState
        icon={SearchX}
        title="Machine not found"
        description="This machine does not exist, or it is not assigned to you."
      />
    </div>
  );
}

function Glossary() {
  return (
    <Fold title="What each sensor means" summary="All fifteen, in the dataset's own words.">
      <dl className="grid gap-x-10 gap-y-4 md:grid-cols-2">
        {(Object.keys(SENSORS) as (keyof typeof SENSORS)[]).flatMap((part) =>
          SENSORS[part].map((sensor) => (
            <div key={`${part}-${sensor.name}`}>
              <dt className="font-medium">
                {sensor.name}
                {sensor.code ? ` (${sensor.code})` : null}
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">{PARTS[part].name}</span>
              </dt>
              <dd className="text-meta text-muted-foreground">
                {sensor.kind === "value" ? `${sensor.measurement.description}.` : sensor.signal.description}
              </dd>
            </div>
          )),
        )}
      </dl>
    </Fold>
  );
}

async function MachineDetail({ id, range }: { id: string; range: RangeKey }) {
  const machines = await serverApi<MachineSummary[]>("/machines");
  const machine = machines.find((m) => m.id === id);
  if (!machine) return <MachineNotFound />;

  const path = `/machines/${encodeURIComponent(id)}`;
  const stage = machine.stale ? STAGE.idle : STAGE.receiving;
  let latest: LatestReading | null;
  let recent: SeriesResponse | null;
  let series: SeriesResponse | null;
  let alerts: AlertSummary[];
  let february: February | null;
  try {
    [latest, recent, series, alerts, february] = await Promise.all([
      serverApi<LatestReading | null>(`${path}/latest`),
      serverApi<SeriesResponse | null>(`${path}/series?hours=${stage.hours}&buckets=${stage.buckets}`),
      serverApi<SeriesResponse | null>(`${path}/series?hours=${RANGES[range].hours}`),
      serverApi<AlertSummary[]>(`/alerts?machine_id=${encodeURIComponent(id)}&limit=${TIMELINE_ALERTS}`),
      serverApi<February | null>("/detection/february"),
    ]);
  } catch (error) {
    // The assignment can be removed between the two requests.
    if (error instanceof NotFound) return <MachineNotFound />;
    throw error;
  }

  const frames = recent ? framesFrom(recent, { all: true }) : [];
  const shown = series ? alertsWithin(alerts, series) : [];
  const bands: Band[] = shown.map((a) => ({
    from: Date.parse(a.started_at),
    to: Date.parse(a.ended_at),
    label: "Alert",
    tone: "alert",
  }));

  return (
    <div className="space-y-8">
      <AutoRefresh seconds={REFRESH_SECONDS} />
      <PageHeader
        back={{ href: "/machines", label: "Machines" }}
        title={machine.name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="code">{machine.id}</span>
            <FeedStatus lastReceivedAt={machine.last_received_at} stale={latest?.stale ?? machine.stale} />
          </span>
        }
      />
      {latest === null || recent === null || frames.length === 0 ? (
        <NoReadings />
      ) : (
        <>
          <MachineExplorer
            // Another replay run, or another length of the past: start over with it.
            key={`${recent.replay_run_id} ${stage.hours}`}
            frames={frames}
            bucketSeconds={recent.bucket_seconds}
            latest={latest}
            limits={february && { oilHighC: february.oil_max_high_c, tankLowBar: february.reservoirs_min_low_bar }}
            shade={alertShade(alerts.filter((a) => a.replay_run_id === recent.replay_run_id))}
            feed={{ machineId: machine.id, runId: recent.replay_run_id, receiving: !machine.stale, hours: stage.hours }}
          >
            {alerts.some((a) => a.active) ? (
              <div className="mb-5 flex">
                <ActiveAlert alerts={alerts} />
              </div>
            ) : null}
          </MachineExplorer>
          {series ? <Trends machineId={machine.id} series={series} range={range} bands={bands} /> : null}
          {series ? <AlertTimeline alerts={shown} series={series} /> : null}
          <Glossary />
          <p className="max-w-[90ch] text-xs text-pretty text-muted-foreground">
            Dataset time of the newest reading: <Timestamp value={latest.event_time} className="text-xs" />; it reached
            ForgeSight on <Timestamp value={latest.received_at} className="text-xs" />. The dataset has no time zone, so
            its times are shown as UTC. Replay run <span className="code whitespace-nowrap">{latest.replay_run_id}</span>. Data:{" "}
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
    <div className="space-y-8" aria-busy="true" aria-label="Loading machine">
      <div className="space-y-3">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-44" />
      </div>
      <div className="glass h-[30rem] rounded-2xl opacity-90" />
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
