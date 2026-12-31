import { ChevronRight, Siren } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AlertStatusBadge, UnusualMarks } from "@/components/alert-items";
import { AutoRefresh } from "@/components/auto-refresh";
import { FilterLinks } from "@/components/filter-links";
import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { formatClock, formatDay, formatMonth } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DETECTORS, NOT_A_DIAGNOSIS, STATUS, formatDuration, unusualTitle } from "@/lib/alerts";
import { serverApi } from "@/lib/server/session";
import type { AlertStatus, AlertSummary, Overview } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Alerts" };

const PAGE_SIZE = 50;
const REFRESH_SECONDS = 10;
const FILTERS: { key: AlertStatus | null; label: string }[] = [
  { key: null, label: "All" },
  { key: "new", label: "New" },
  { key: "acknowledged", label: "Acknowledged" },
  { key: "resolved", label: "Resolved" },
];

function parseStatus(value: string | string[] | undefined): AlertStatus | null {
  return typeof value === "string" && value in STATUS ? (value as AlertStatus) : null;
}

function parseBefore(value: string | string[] | undefined): number | null {
  const n = typeof value === "string" ? Number(value) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function href(status: AlertStatus | null, before?: number): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (before) params.set("before", String(before));
  const query = params.toString();
  return query ? `/alerts?${query}` : "/alerts";
}

function StatusFilter({ status, counts }: { status: AlertStatus | null; counts?: Overview["alerts"] }) {
  const total = counts && counts.new + counts.acknowledged + counts.resolved;
  return (
    <FilterLinks
      label="Status"
      items={FILTERS.map((f) => ({
        label: f.label,
        count: counts && (f.key ? counts[f.key] : total),
        href: href(f.key),
        current: f.key === status,
      }))}
    />
  );
}

async function CountedFilter({ status }: { status: AlertStatus | null }) {
  const { alerts } = await serverApi<Overview>("/overview");
  return <StatusFilter status={status} counts={alerts} />;
}

/** One line per alert on a wide screen; on a tablet and a phone each takes two. */
const COLUMNS = "md:grid-cols-[auto_minmax(0,1fr)_auto] xl:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_10rem_8.5rem_1rem]";

const length = (alert: AlertSummary) => Date.parse(alert.ended_at) - Date.parse(alert.started_at);

function AlertRow({ alert, longest, showMachine }: { alert: AlertSummary; longest: number; showMachine: boolean }) {
  const { label, icon: Icon } = DETECTORS[alert.detector];
  return (
    <li>
      <Link
        href={`/alerts/${alert.id}`}
        className={cn(
          "group grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1.5 px-5 py-3.5 transition-colors outline-none hover:bg-subtle focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset",
          COLUMNS,
        )}
      >
        <span className="hidden md:row-span-2 md:block xl:row-span-1">
          <UnusualMarks unusual={alert.unusual} />
        </span>
        <span className="min-w-0">
          <span className="block font-medium">{unusualTitle(alert.unusual)}</span>
          <span className="numeric block text-meta text-muted-foreground">
            {formatDay(alert.started_at, { year: false })}, {formatClock(alert.started_at)}
            {showMachine ? <span className="code">, {alert.machine_id}</span> : null}
          </span>
        </span>
        <span className="numeric col-start-1 text-meta text-muted-foreground md:col-start-2 xl:col-start-auto">
          {formatDuration(alert.started_at, alert.ended_at)}
          {/* Beside the longest alert in the list. */}
          <span className="mt-1.5 hidden h-1.5 max-w-44 overflow-hidden rounded-full bg-muted xl:block" aria-hidden>
            <span
              className="block h-full min-w-1 rounded-full bg-brand/70"
              style={{ width: `${(length(alert) / longest) * 100}%` }}
            />
          </span>
        </span>
        <span className="col-start-2 flex items-center gap-2 justify-self-end text-meta text-muted-foreground md:col-start-3 xl:col-start-auto xl:justify-self-start">
          <Icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden /> {label}
        </span>
        <span className="col-start-2 row-start-1 flex flex-wrap justify-end gap-1.5 self-start md:col-start-3 xl:col-start-auto xl:row-start-auto xl:justify-start xl:self-center">
          {alert.active ? <Badge variant="critical">Active</Badge> : null}
          <AlertStatusBadge status={alert.status} />
        </span>
        <ChevronRight
          className="hidden size-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 xl:block"
          aria-hidden
        />
      </Link>
    </li>
  );
}

async function AlertList({ status, before }: { status: AlertStatus | null; before: number | null }) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE + 1) });
  if (status) params.set("status", status);
  if (before) params.set("before_id", String(before));
  // One extra alert tells whether an older page exists.
  const alerts = await serverApi<AlertSummary[]>(`/alerts?${params}`);
  const hasOlder = alerts.length > PAGE_SIZE;
  const shown = alerts.slice(0, PAGE_SIZE);

  if (shown.length === 0) {
    return (
      <div className="panel">
        <EmptyState
          icon={Siren}
          title={before ? "No older alerts" : status ? `No ${STATUS[status].label.toLowerCase()} alerts` : "No alerts yet"}
          description="ForgeSight raises an alert when the readings stay unusual for three 5-minute windows in a row."
          action={
            before || status ? (
              <Button variant="outline" size="sm" asChild>
                <Link href="/alerts">Show all alerts</Link>
              </Button>
            ) : null
          }
        />
      </div>
    );
  }

  const months = Map.groupBy(shown, (alert) => formatMonth(alert.started_at));
  const longest = Math.max(...shown.map(length), 1);
  const showMachine = new Set(shown.map((alert) => alert.machine_id)).size > 1;
  return (
    <div className="space-y-6">
      {[...months].map(([month, items]) => (
        <section key={month} aria-label={month} className="space-y-2.5">
          <h2 className="text-meta font-medium text-muted-foreground">{month}</h2>
          <ul className="panel divide-y overflow-hidden">
            {items.map((alert) => (
              <AlertRow key={alert.id} alert={alert} longest={longest} showMachine={showMachine} />
            ))}
          </ul>
        </section>
      ))}
      {before || hasOlder ? (
        <nav aria-label="Alert pages" className="flex items-center justify-center gap-2">
          {before ? (
            <Button variant="outline" asChild>
              <Link href={href(status)}>Newest</Link>
            </Button>
          ) : null}
          {hasOlder ? (
            <Button variant="outline" asChild>
              <Link href={href(status, shown[shown.length - 1].id)}>Older alerts</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="panel divide-y" aria-busy="true" aria-label="Loading alerts">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="flex h-[4.25rem] items-center gap-4 px-5">
          <Skeleton className="h-7 w-23" />
          <Skeleton className="h-4 w-56" />
        </div>
      ))}
    </div>
  );
}

export default async function Page({ searchParams }: PageProps<"/alerts">) {
  const query = await searchParams;
  const status = parseStatus(query.status);
  const before = parseBefore(query.before);
  return (
    <PageContainer className="space-y-6">
      <AutoRefresh seconds={REFRESH_SECONDS} />
      <PageHeader title="Alerts" description={`Times when the compressor behaved unlike February, newest first. ${NOT_A_DIAGNOSIS}`} />
      <Suspense fallback={<StatusFilter status={status} />}>
        <CountedFilter status={status} />
      </Suspense>
      <Suspense key={`${status}-${before}`} fallback={<ListSkeleton />}>
        <AlertList status={status} before={before} />
      </Suspense>
    </PageContainer>
  );
}
