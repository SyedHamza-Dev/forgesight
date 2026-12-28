import { Siren } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AutoRefresh } from "@/components/auto-refresh";
import { formatValue } from "@/components/charts/format";
import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Timestamp } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DETECTORS, NOT_A_DIAGNOSIS, STATUS, formatDuration } from "@/lib/alerts";
import { serverApi } from "@/lib/server/session";
import type { AlertStatus, AlertSummary } from "@/lib/types";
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

function Filters({ status }: { status: AlertStatus | null }) {
  return (
    <nav aria-label="Status" className="flex w-fit rounded-md border p-0.5">
      {FILTERS.map((f) => (
        <Link
          key={f.label}
          href={href(f.key)}
          aria-current={f.key === status ? "page" : undefined}
          className={cn(
            "h-7 rounded-sm px-2.5 text-xs leading-7 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
            f.key === status ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {f.label}
        </Link>
      ))}
    </nav>
  );
}

async function AlertTable({ status, before }: { status: AlertStatus | null; before: number | null }) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE + 1) });
  if (status) params.set("status", status);
  if (before) params.set("before_id", String(before));
  // One extra alert tells whether an older page exists.
  const alerts = await serverApi<AlertSummary[]>(`/alerts?${params}`);
  const hasOlder = alerts.length > PAGE_SIZE;
  const shown = alerts.slice(0, PAGE_SIZE);

  if (shown.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border-strong">
        <EmptyState
          icon={Siren}
          title={before ? "No older alerts" : status ? `No ${STATUS[status].label.toLowerCase()} alerts` : "No alerts yet"}
          description="An alert is raised when three 5-minute windows in a row score above a detector's threshold. Alerts come from the replayed dataset."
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

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-md border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Raised (dataset time)</TableHead>
              <TableHead>Detector</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead className="text-right">Peak score / threshold</TableHead>
              <TableHead>Detection</TableHead>
              <TableHead>Review</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((alert) => (
              <TableRow key={alert.id}>
                <TableCell className="whitespace-nowrap">
                  <Link
                    href={`/alerts/${alert.id}`}
                    className="underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
                  >
                    <Timestamp value={alert.raised_at} seconds={false} />
                  </Link>
                  <p className="numeric text-xs text-muted-foreground">{alert.machine_id}</p>
                </TableCell>
                <TableCell>{DETECTORS[alert.detector].label}</TableCell>
                <TableCell className="numeric text-meta">{formatDuration(alert.started_at, alert.ended_at)}</TableCell>
                <TableCell className="numeric text-right text-meta">
                  {formatValue(alert.peak_score, 3)} / {formatValue(alert.threshold, 3)}
                </TableCell>
                <TableCell>
                  <Badge variant={alert.active ? "critical" : "neutral"}>{alert.active ? "Active" : "Cleared"}</Badge>
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS[alert.status].tone}>{STATUS[alert.status].label}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <nav aria-label="Alert pages" className="flex items-center justify-end gap-2">
        {before ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={href(status)}>Newest</Link>
          </Button>
        ) : null}
        {hasOlder ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={href(status, shown[shown.length - 1].id)}>Older alerts</Link>
          </Button>
        ) : null}
      </nav>
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading alerts">
      <Skeleton className="h-9 w-full" />
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-12 w-full" />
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
      <PageHeader
        title="Alerts"
        description={`Newest first, from each machine's latest replay run. ${NOT_A_DIAGNOSIS}`}
      />
      <Filters status={status} />
      <Suspense key={`${status}-${before}`} fallback={<TableSkeleton />}>
        <AlertTable status={status} before={before} />
      </Suspense>
    </PageContainer>
  );
}
