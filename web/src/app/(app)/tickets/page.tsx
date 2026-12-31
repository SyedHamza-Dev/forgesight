import { ChevronRight, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FilterLinks } from "@/components/filter-links";
import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { TicketPriorityMark, TicketStatusBadge } from "@/components/ticket-marks";
import { When } from "@/components/timestamp";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { serverApi } from "@/lib/server/session";
import { TICKET_STATUS } from "@/lib/tickets";
import type { Overview, TicketStatus, TicketSummary } from "@/lib/types";

export const metadata: Metadata = { title: "Tickets" };

const PAGE_SIZE = 50;
const STATUSES = Object.keys(TICKET_STATUS) as TicketStatus[];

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

function StatusFilter({ status, counts }: { status: TicketStatus | null; counts?: Overview["tickets"] }) {
  const total = counts && STATUSES.reduce((sum, s) => sum + counts[s], 0);
  return (
    <FilterLinks
      label="Status"
      items={[null, ...STATUSES].map((s) => ({
        label: s ? TICKET_STATUS[s].label : "All",
        count: counts && (s ? counts[s] : total),
        href: href(s),
        current: s === status,
      }))}
    />
  );
}

async function CountedFilter({ status }: { status: TicketStatus | null }) {
  const { tickets } = await serverApi<Overview>("/overview");
  return <StatusFilter status={status} counts={tickets} />;
}

async function TicketList({ status, before }: { status: TicketStatus | null; before: number | null }) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE + 1) });
  if (status) params.set("status", status);
  if (before) params.set("before_id", String(before));
  // One extra ticket tells whether an older page exists.
  const tickets = await serverApi<TicketSummary[]>(`/tickets?${params}`);
  const hasOlder = tickets.length > PAGE_SIZE;
  const shown = tickets.slice(0, PAGE_SIZE);

  if (shown.length === 0) {
    return (
      <div className="panel">
        <EmptyState
          icon={Wrench}
          title={before ? "No older tickets" : status ? "No tickets with this status" : "No tickets yet"}
          description="An engineer or admin creates a ticket from an investigation."
          action={
            <Button variant="outline" size="sm" asChild>
              {before || status ? <Link href="/tickets">Show all tickets</Link> : <Link href="/alerts">See the alerts</Link>}
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ul className="panel divide-y overflow-hidden">
        {shown.map((ticket) => (
          <li key={ticket.id}>
            <Link
              href={`/tickets/${ticket.id}`}
              className="group grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-2 px-5 py-4 transition-colors outline-none hover:bg-subtle focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset lg:grid-cols-[minmax(0,1fr)_9rem_8rem_1rem]"
            >
              <span className="col-span-2 min-w-0 lg:col-span-1">
                <span className="block font-medium break-words">{ticket.title}</span>
                <span className="block text-meta text-muted-foreground">
                  Ticket {ticket.id}, {ticket.created_by}, <When value={ticket.created_at} />
                </span>
              </span>
              <TicketPriorityMark priority={ticket.priority} />
              <span className="justify-self-end lg:justify-self-start">
                <TicketStatusBadge status={ticket.status} />
              </span>
              <ChevronRight
                className="hidden size-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 lg:block"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
      {before || hasOlder ? (
        <nav aria-label="Ticket pages" className="flex items-center justify-center gap-2">
          {before ? (
            <Button variant="outline" asChild>
              <Link href={href(status)}>Newest</Link>
            </Button>
          ) : null}
          {hasOlder ? (
            <Button variant="outline" asChild>
              <Link href={href(status, shown[shown.length - 1].id)}>Older tickets</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="panel divide-y" aria-busy="true" aria-label="Loading tickets">
      {[0, 1, 2].map((i) => (
        <div key={i} className="space-y-2 px-5 py-4">
          <Skeleton className="h-4 w-72 max-w-full" />
          <Skeleton className="h-3.5 w-48" />
        </div>
      ))}
    </div>
  );
}

export default async function Page({ searchParams }: PageProps<"/tickets">) {
  const query = await searchParams;
  const status = parseStatus(query.status);
  const before = parseBefore(query.before);
  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Tickets" description="Maintenance work people asked for after an investigation." />
      <Suspense fallback={<StatusFilter status={status} />}>
        <CountedFilter status={status} />
      </Suspense>
      <Suspense key={`${status}-${before}`} fallback={<ListSkeleton />}>
        <TicketList status={status} before={before} />
      </Suspense>
    </PageContainer>
  );
}
