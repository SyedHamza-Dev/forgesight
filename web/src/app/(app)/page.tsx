import { Activity, ArrowRight, Check, ChevronRight, Fan, type LucideIcon, Search, Siren, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { AlertItems } from "@/components/alert-items";
import { AutoRefresh } from "@/components/auto-refresh";
import { EventTimeline } from "@/components/charts/event-timeline";
import { timelineTicks } from "@/components/charts/format";
import { NoMachines, NoReadings } from "@/components/empty-machine";
import { FeedStatus } from "@/components/feed-status";
import { framesFrom } from "@/components/machine/frames";
import { MachineStage } from "@/components/machine/machine-stage";
import { ActiveAlert, alertShade } from "@/components/machine/stage-alerts";
import { PageHeader, Section } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { When, formatDay } from "@/components/timestamp";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DETECTORS, unusualTitle } from "@/lib/alerts";
import { REPORTED_LEAKS } from "@/lib/sensors";
import { serverApi } from "@/lib/server/session";
import type { AlertSummary, Detector, February, MachineSummary, Overview, SeriesResponse } from "@/lib/types";

export const metadata: Metadata = { title: "Overview" };

const DAY = 86_400_000;
// How often the page asks what changed. While readings arrive, the machine itself asks every
// second (components/machine/use-arriving.ts).
const REFRESH_SECONDS = { receiving: 5, idle: 10 };

/** The page's one sentence: what needs a person now. */
function headline({ active_alerts: active, alerts }: Overview): string {
  if (active) return active === 1 ? "One alert is still active" : `${active} alerts are still active`;
  if (alerts.new) return alerts.new === 1 ? "One alert is waiting for a review" : `${alerts.new} alerts are waiting for a review`;
  return "Nothing needs your attention";
}

function checkedPeriod({ checked_from: from, checked_to: to }: Overview): string {
  if (!from || !to) return "none yet";
  return formatDay(from) === formatDay(to) ? formatDay(to) : `${formatDay(from, { year: false })} to ${formatDay(to)}`;
}

function count(n: number): string {
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} million` : n.toLocaleString("en-US");
}

function Step({
  icon: Icon,
  value,
  label,
  note,
  href,
}: {
  icon: LucideIcon;
  value: string;
  label: string;
  note: ReactNode;
  href?: string;
}) {
  const body = (
    <>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-subtle text-brand-text">
        <Icon className="size-4.5" strokeWidth={1.9} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="display numeric block text-xl leading-6 font-semibold">{value}</span>
        <span className="block text-sm">{label}</span>
        <span className="block text-xs text-muted-foreground">{note}</span>
      </span>
    </>
  );
  const layout = "flex h-full flex-col items-start gap-2.5 rounded-lg p-3 sm:flex-row sm:gap-3";
  return (
    <li className="relative flex-1 xl:not-last:pr-7">
      {href ? (
        <Link href={href} className={`${layout} transition-colors outline-none hover:bg-subtle focus-visible:ring-3 focus-visible:ring-ring/40`}>
          {body}
        </Link>
      ) : (
        <div className={layout}>{body}</div>
      )}
      <ChevronRight className="absolute top-6 right-1.5 hidden size-4 text-border-strong xl:block [li:last-child>&]:hidden" aria-hidden />
    </li>
  );
}

/** What ForgeSight does, told with this replay's own numbers. */
function Steps({ overview }: { overview: Overview }) {
  const { alerts, tickets } = overview;
  const allAlerts = alerts.new + alerts.acknowledged + alerts.resolved;
  const allTickets = tickets.open + tickets.in_progress + tickets.done + tickets.cancelled;
  const working = tickets.open + tickets.in_progress;
  return (
    <ol aria-label="From readings to repairs" className="panel grid grid-cols-2 gap-1 p-2 xl:flex">
      <Step
        icon={Activity}
        value={count(overview.readings_checked)}
        label="readings checked"
        note={checkedPeriod(overview)}
      />
      <Step icon={Siren} href="/alerts" value={count(allAlerts)} label={allAlerts === 1 ? "alert" : "alerts"} note={`${alerts.new} not reviewed`} />
      <Step
        icon={Search}
        value={count(overview.investigations)}
        label={overview.investigations === 1 ? "investigation" : "investigations"}
        note="evidence and possible reasons"
      />
      <Step
        icon={Wrench}
        href="/tickets"
        value={count(allTickets)}
        label={allTickets === 1 ? "ticket" : "tickets"}
        note={working ? `${working} to be done` : "none to be done"}
      />
    </ol>
  );
}

/** Every alert of the replay beside the air leaks the operator reported. */
function History({ alerts, overview }: { alerts: AlertSummary[]; overview: Overview }) {
  if (!overview.checked_from || !overview.checked_to) return null;
  const start = Date.parse(overview.checked_from);
  const end = Date.parse(overview.checked_to);
  const leaks = REPORTED_LEAKS.periods
    .map((p) => ({ from: Date.parse(p.from), to: Date.parse(p.to), label: "Reported air leak" }))
    .filter((p) => p.to > start && p.from < end);
  const mine = alerts.filter((a) => a.machine_id === REPORTED_LEAKS.machineId);
  const during = (a: AlertSummary, leak: { from: number; to: number }) =>
    Date.parse(a.started_at) < leak.to && Date.parse(a.ended_at) > leak.from;
  const found = leaks.filter((leak) => mine.some((a) => during(a, leak))).length;
  const outside = mine.filter((a) => !leaks.some((leak) => during(a, leak))).length;

  const ticks: { t: number; label: string }[] = [];
  if (end - start < 60 * DAY) {
    ticks.push(...timelineTicks(start, end));
  } else {
    for (let d = new Date(start); d.getTime() < end; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
      // The first and last few days leave no room for a centred label.
      if (d.getTime() - start > 3 * DAY && end - d.getTime() > 3 * DAY) {
        ticks.push({ t: d.getTime(), label: formatDay(d.getTime(), { year: false }).split(" ")[1] });
      }
    }
  }
  return (
    <Section
      title="Alerts and reported leaks"
      description={
        leaks.length
          ? `${found} of ${leaks.length} air leaks reported by the operator raised an alert. ${outside} ${outside === 1 ? "alert lies" : "alerts lie"} outside them.`
          : "No air leak was reported in this period."
      }
      className="min-w-0"
    >
      <div className="panel p-5">
        <EventTimeline
          start={start}
          end={end}
          ticks={ticks}
          lanes={[
            { name: "Reported leaks", tone: "reported", events: leaks },
            ...(Object.keys(DETECTORS) as Detector[]).map((detector) => ({
              name: DETECTORS[detector].label,
              tone: "past" as const,
              events: mine
                .filter((a) => a.detector === detector)
                .map((a) => ({
                  from: Date.parse(a.started_at),
                  to: Date.parse(a.ended_at),
                  label: unusualTitle(a.unusual),
                  href: `/alerts/${a.id}`,
                  tone: a.active ? ("alert" as const) : undefined,
                })),
            })),
          ]}
        />
      </div>
    </Section>
  );
}

function Waiting({ alerts }: { alerts: AlertSummary[] }) {
  return (
    <Section
      title="Waiting for a review"
      actions={
        <Link
          href="/alerts"
          className="flex items-center gap-1 rounded-md text-meta text-brand-text outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          All alerts <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      }
      className="min-w-0"
    >
      <div className="panel overflow-hidden">
        {alerts.length ? (
          <AlertItems label="Newest alerts to review" alerts={alerts} />
        ) : (
          <EmptyState icon={Check} title="All alerts are reviewed" className="py-8" />
        )}
      </div>
    </Section>
  );
}

async function OverviewContent() {
  const [machines, overview, alerts, february] = await Promise.all([
    serverApi<MachineSummary[]>("/machines"),
    serverApi<Overview>("/overview"),
    // The API's maximum; the whole replay raises fewer.
    serverApi<AlertSummary[]>("/alerts?limit=200"),
    serverApi<February | null>("/detection/february"),
  ]);
  if (machines.length === 0) return <NoMachines />;

  const machine = machines.find((m) => m.last_received_at) ?? machines[0];
  const path = `/machines/${encodeURIComponent(machine.id)}`;
  const series = machine.last_received_at ? await serverApi<SeriesResponse | null>(`${path}/series?hours=1`) : null;
  const frames = series ? framesFrom(series) : [];
  const waiting = alerts.filter((a) => a.active || a.status === "new");
  const mine = alerts.filter((a) => a.machine_id === machine.id);

  return (
    <div className="space-y-8">
      <AutoRefresh seconds={machine.stale ? REFRESH_SECONDS.idle : REFRESH_SECONDS.receiving} />
      <PageHeader
        title={frames.length ? headline(overview) : "Waiting for the first readings"}
        description={
          series ? (
            <>
              Last reading of <span className="whitespace-nowrap">{machine.name}</span>: <When value={series.end} />.
            </>
          ) : undefined
        }
        actions={
          waiting.length ? (
            <Button asChild>
              <Link href={`/alerts/${waiting[0].id}`}>
                Open the newest <ArrowRight data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          ) : null
        }
      />
      {series && frames.length ? (
        <section aria-label={machine.name} className="glass animate-rise rounded-2xl p-5 shadow-md sm:p-7">
          <MachineStage
            // Another replay run is another story: start over with it.
            key={series.replay_run_id}
            frames={frames}
            feed={{ machineId: machine.id, runId: series.replay_run_id, receiving: !machine.stale, hours: 1 }}
            limits={february && { oilHighC: february.oil_max_high_c, tankLowBar: february.reservoirs_min_low_bar }}
            shade={alertShade(mine)}
            autoPlay={machine.stale}
            seconds={14}
            playLabel="Play the last hour"
            playing="The last hour of readings in fast motion."
          >
            <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
              <h2 className="display text-lg font-semibold whitespace-nowrap">{machine.name}</h2>
              <FeedStatus lastReceivedAt={machine.last_received_at} stale={machine.stale} glass />
              <ActiveAlert alerts={mine} />
              <Link
                href={path}
                className="ml-auto flex items-center gap-1 rounded-md text-meta text-stage-muted outline-none hover:text-stage-foreground focus-visible:ring-3 focus-visible:ring-air/60"
              >
                All readings <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>
          </MachineStage>
        </section>
      ) : (
        <NoReadings icon={Fan} />
      )}
      <Steps overview={overview} />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] xl:gap-6">
        <History alerts={alerts} overview={overview} />
        <Waiting alerts={waiting.slice(0, 4)} />
      </div>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading overview">
      <div className="space-y-2.5">
        <Skeleton className="h-8 w-96 max-w-full" />
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="glass h-[30rem] rounded-2xl opacity-90" />
      <Skeleton className="h-22 w-full rounded-xl" />
    </div>
  );
}

export default function OverviewPage() {
  return (
    <PageContainer>
      <Suspense fallback={<OverviewSkeleton />}>
        <OverviewContent />
      </Suspense>
    </PageContainer>
  );
}
