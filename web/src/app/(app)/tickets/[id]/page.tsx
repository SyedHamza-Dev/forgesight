import { ArrowUpRight, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { PageHeader, Section } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { TicketPriorityMark, TicketStatusBadge } from "@/components/ticket-marks";
import { When } from "@/components/timestamp";
import { Skeleton } from "@/components/ui/skeleton";
import { NotFound, getCurrentUser, serverApi } from "@/lib/server/session";
import { TICKET_PRIORITY, TICKET_STATUS } from "@/lib/tickets";
import type { Ticket, TicketChange } from "@/lib/types";

import { ChangeTicket } from "./change-ticket";

export const metadata: Metadata = { title: "Ticket" };

function TicketNotFound() {
  return (
    <div className="panel">
      <EmptyState
        icon={SearchX}
        title="Ticket not found"
        description="This ticket does not exist, or it is on a machine that is not assigned to you."
      />
    </div>
  );
}

function describe(change: TicketChange): string {
  return change.field === "status"
    ? `Status changed from ${TICKET_STATUS[change.old].label} to ${TICKET_STATUS[change.new].label}`
    : `Priority changed from ${TICKET_PRIORITY[change.old].label} to ${TICKET_PRIORITY[change.new].label}`;
}

function HistoryRow({ text, who, when }: { text: string; who: string; when: string }) {
  return (
    <li className="relative pb-5 pl-6 last:pb-0">
      <span className="absolute top-2 bottom-0 left-[3.5px] w-px bg-border [li:last-child>&]:hidden" aria-hidden />
      <span className="absolute top-1.5 left-0 size-2 rounded-full bg-brand ring-4 ring-card" aria-hidden />
      <p>{text}</p>
      <p className="text-meta text-muted-foreground">
        {who}, <When value={when} />
      </p>
    </li>
  );
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-meta text-muted-foreground">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const LINK =
  "inline-flex items-center gap-1 font-medium text-brand-text underline-offset-2 outline-none hover:underline focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/40";

async function TicketView({ id }: { id: number }) {
  const user = await getCurrentUser();
  let ticket: Ticket;
  try {
    ticket = await serverApi<Ticket>(`/tickets/${id}`);
  } catch (error) {
    if (error instanceof NotFound) return <TicketNotFound />;
    throw error;
  }

  return (
    <div className="space-y-7">
      <PageHeader
        back={{ href: "/tickets", label: "Tickets" }}
        title={ticket.title}
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span>Ticket {ticket.id}</span>
            <TicketStatusBadge status={ticket.status} />
            <TicketPriorityMark priority={ticket.priority} />
          </span>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="space-y-7">
          <section aria-label="Work to do" className="panel space-y-2 p-6">
            <h2 className="text-meta text-muted-foreground">Work to do</h2>
            <p className="max-w-prose text-base leading-relaxed break-words whitespace-pre-wrap">{ticket.note}</p>
          </section>
          <Section title="History">
            <ol className="panel p-6">
              {ticket.history.map((change, n) => (
                <HistoryRow
                  key={ticket.history.length - n}
                  text={describe(change)}
                  who={change.changed_by}
                  when={change.changed_at}
                />
              ))}
              <HistoryRow text="Created" who={ticket.created_by} when={ticket.created_at} />
            </ol>
          </Section>
        </div>
        <section aria-label="Details" className="panel space-y-5 p-6 max-lg:order-first">
          {user.role === "operator" ? (
            <p className="text-meta text-muted-foreground">Engineers and admins change tickets.</p>
          ) : (
            <ChangeTicket ticket={ticket} />
          )}
          <dl className="space-y-3 border-t pt-5">
            <Detail term="Why it was created">
              <Link href={`/investigations/${ticket.investigation_id}`} className={LINK}>
                Investigation {ticket.investigation_id} <ArrowUpRight className="size-3.5" aria-hidden />
              </Link>
            </Detail>
            <Detail term="Machine">
              <Link href={`/machines/${encodeURIComponent(ticket.machine_id)}`} className={LINK}>
                {ticket.machine_id} <ArrowUpRight className="size-3.5" aria-hidden />
              </Link>
            </Detail>
          </dl>
        </section>
      </div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-7" aria-busy="true" aria-label="Loading ticket">
      <div className="space-y-3">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-8 w-96 max-w-full" />
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    </div>
  );
}

export default async function TicketPage({ params }: PageProps<"/tickets/[id]">) {
  const { id } = await params;
  const ticketId = /^[1-9]\d{0,14}$/.test(id) ? Number(id) : null;
  return (
    <PageContainer>
      {ticketId === null ? (
        <TicketNotFound />
      ) : (
        <Suspense fallback={<DetailSkeleton />}>
          <TicketView id={ticketId} />
        </Suspense>
      )}
    </PageContainer>
  );
}
