import { ClipboardList } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FilterLinks } from "@/components/filter-links";
import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Timestamp } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { serverApi } from "@/lib/server/session";
import { TICKET_PRIORITY, TICKET_STATUS } from "@/lib/tickets";
import type { TicketStatus, TicketSummary } from "@/lib/types";

export const metadata: Metadata = { title: "Tickets" };

const PAGE_SIZE = 50;

function parseStatus(value: string | string[] | undefined): TicketStatus | null {
  return typeof value === "string" && Object.hasOwn(TICKET_STATUS, value) ? (value as TicketStatus) : null;
}

function parseBefore(value: string | string[] | undefined): number | null {
  const n = typeof value === "string" ? Number(value) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function href(status: TicketStatus | null, before?: number): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (before) params.set("before", String(before));
  const query = params.toString();
  return query ? `/tickets?${query}` : "/tickets";
}

async function TicketTable({ status, before }: { status: TicketStatus | null; before: number | null }) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE + 1) });
  if (status) params.set("status", status);
  if (before) params.set("before_id", String(before));
  // One extra ticket tells whether an older page exists.
  const tickets = await serverApi<TicketSummary[]>(`/tickets?${params}`);
  const hasOlder = tickets.length > PAGE_SIZE;
  const shown = tickets.slice(0, PAGE_SIZE);

  if (shown.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border-strong">
        <EmptyState
          icon={ClipboardList}
          title={before ? "No older tickets" : status ? "No tickets with this status" : "No tickets yet"}
          description="An engineer or admin creates a ticket from an investigation."
          action={
            before || status ? (
              <Button variant="outline" size="sm" asChild>
                <Link href="/tickets">Show all tickets</Link>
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
              <TableHead>Ticket</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((ticket) => (
              <TableRow key={ticket.id}>
                <TableCell className="min-w-56 whitespace-normal">
                  <Link
                    href={`/tickets/${ticket.id}`}
                    className="font-medium break-words underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40"
                  >
                    {ticket.title}
                  </Link>
                  <p className="numeric text-xs text-muted-foreground">{ticket.machine_id}</p>
                </TableCell>
                <TableCell>
                  <Badge variant={TICKET_PRIORITY[ticket.priority].tone}>{TICKET_PRIORITY[ticket.priority].label}</Badge>
                </TableCell>
                <TableCell>
                  <Badge variant={TICKET_STATUS[ticket.status].tone}>{TICKET_STATUS[ticket.status].label}</Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <Timestamp value={ticket.created_at} seconds={false} />
                  <p className="text-xs text-muted-foreground">{ticket.created_by}</p>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <nav aria-label="Ticket pages" className="flex items-center justify-end gap-2">
        {before ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={href(status)}>Newest</Link>
          </Button>
        ) : null}
        {hasOlder ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={href(status, shown[shown.length - 1].id)}>Older tickets</Link>
          </Button>
        ) : null}
      </nav>
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading tickets">
      <Skeleton className="h-9 w-full" />
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

export default async function Page({ searchParams }: PageProps<"/tickets">) {
  const query = await searchParams;
  const status = parseStatus(query.status);
  const before = parseBefore(query.before);
  const filters = [null, ...(Object.keys(TICKET_STATUS) as TicketStatus[])];
  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Tickets" description="Maintenance work people asked for after an investigation. Newest first." />
      <FilterLinks
        label="Status"
        items={filters.map((s) => ({
          label: s ? TICKET_STATUS[s].label : "All",
          href: href(s),
          current: s === status,
        }))}
      />
      <Suspense key={`${status}-${before}`} fallback={<TableSkeleton />}>
        <TicketTable status={status} before={before} />
      </Suspense>
    </PageContainer>
  );
}
