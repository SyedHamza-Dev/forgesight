import { SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Timestamp } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { NotFound, getCurrentUser, serverApi } from "@/lib/server/session";
import { TICKET_PRIORITY, TICKET_STATUS } from "@/lib/tickets";
import type { Ticket, TicketChange } from "@/lib/types";

import { ChangeTicket } from "./change-ticket";

export const metadata: Metadata = { title: "Ticket" };

function TicketNotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="Ticket not found"
      description="This ticket does not exist, or it is on a machine that is not assigned to you."
    />
  );
}

function describe(change: TicketChange): string {
  return change.field === "status"
    ? `Status changed from ${TICKET_STATUS[change.old].label} to ${TICKET_STATUS[change.new].label}`
    : `Priority changed from ${TICKET_PRIORITY[change.old].label} to ${TICKET_PRIORITY[change.new].label}`;
}

function HistoryRow({ text, who, when }: { text: string; who: string; when: string }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm">
      <span>{text}</span>
      <span className="text-xs text-muted-foreground">
        {who}, <Timestamp value={when} seconds={false} />
      </span>
    </li>
  );
}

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
    <div className="space-y-6">
      <PageHeader
        title={ticket.title}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Ticket {ticket.id} from</span>
            <Link href={`/investigations/${ticket.investigation_id}`} className="underline underline-offset-2">
              Investigation {ticket.investigation_id}
            </Link>
            <span>on</span>
            <Link href={`/machines/${encodeURIComponent(ticket.machine_id)}`} className="numeric underline underline-offset-2">
              {ticket.machine_id}
            </Link>
          </span>
        }
        actions={
          <span className="flex gap-2">
            <Badge variant={TICKET_PRIORITY[ticket.priority].tone}>{TICKET_PRIORITY[ticket.priority].label} priority</Badge>
            <Badge variant={TICKET_STATUS[ticket.status].tone}>{TICKET_STATUS[ticket.status].label}</Badge>
          </span>
        }
      />
      <section aria-label="Work to do" className="space-y-2">
        <h2 className="text-sm font-semibold">Work to do</h2>
        <p className="max-w-prose text-sm break-words whitespace-pre-wrap">{ticket.note}</p>
      </section>
      {user.role === "operator" ? (
        <p className="text-xs text-muted-foreground">Engineers and admins change tickets.</p>
      ) : (
        <ChangeTicket ticket={ticket} />
      )}
      <section aria-label="History" className="space-y-2">
        <h2 className="text-sm font-semibold">History</h2>
        <ul className="divide-y border-y">
          {ticket.history.map((change, n) => (
            <HistoryRow key={ticket.history.length - n} text={describe(change)} who={change.changed_by} when={change.changed_at} />
          ))}
          <HistoryRow text="Created" who={ticket.created_by} when={ticket.created_at} />
        </ul>
      </section>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading ticket">
      <Skeleton className="h-12 w-64" />
      <Skeleton className="h-24 w-full" />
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
