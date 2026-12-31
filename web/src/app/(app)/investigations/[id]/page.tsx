import { SearchX, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AutoRefresh } from "@/components/auto-refresh";
import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { TicketStatusBadge } from "@/components/ticket-marks";
import { When, formatClock, formatDay } from "@/components/timestamp";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { alertHeadline, measured } from "@/lib/alerts";
import { NotFound, getCurrentUser, serverApi } from "@/lib/server/session";
import type { AlertDetail, Investigation, TicketSummary } from "@/lib/types";

import { Board } from "./board";
import { CreateTicket } from "./create-ticket";

export const metadata: Metadata = { title: "Investigation" };

const REFRESH_SECONDS = 5;

function InvestigationNotFound() {
  return (
    <div className="panel">
      <EmptyState
        icon={SearchX}
        title="Investigation not found"
        description="This investigation does not exist, or it is on a machine that is not assigned to you."
      />
    </div>
  );
}

async function InvestigationView({ id }: { id: number }) {
  let investigation: Investigation;
  try {
    investigation = await serverApi<Investigation>(`/investigations/${id}`);
  } catch (error) {
    if (error instanceof NotFound) return <InvestigationNotFound />;
    throw error;
  }
  const [user, tickets, alert] = await Promise.all([
    getCurrentUser(),
    serverApi<TicketSummary[]>(`/tickets?investigation_id=${id}`),
    serverApi<AlertDetail>(`/alerts/${investigation.alert_id}`).catch((error: unknown) => {
      // The machine assignment can be removed between the two requests.
      if (error instanceof NotFound) return null;
      throw error;
    }),
  ]);
  const { package: evidence, explanation } = investigation;
  const waiting = explanation.status === "pending" || explanation.status === "running";
  const ticket = tickets[0];

  return (
    <div className="space-y-7">
      {waiting ? <AutoRefresh seconds={REFRESH_SECONDS} /> : null}
      <PageHeader
        back={{
          href: `/alerts/${investigation.alert_id}`,
          label: alert ? `Alert, ${formatDay(alert.started_at)}, ${formatClock(alert.started_at)}` : "Alert",
        }}
        title={alert ? alertHeadline(alert).question : `Investigation ${investigation.id}`}
        description={
          <>
            Investigation {investigation.id}, started by {investigation.created_by}, <When value={investigation.created_at} />
          </>
        }
        actions={
          ticket ? (
            <Button variant="outline" asChild>
              <Link href={`/tickets/${ticket.id}`} title={ticket.title}>
                <Wrench aria-hidden /> Ticket {ticket.id}
                <TicketStatusBadge status={ticket.status} />
              </Link>
            </Button>
          ) : user.role !== "operator" ? (
            <CreateTicket investigationId={investigation.id} />
          ) : null
        }
      />
      <Board
        explanation={explanation}
        evidence={evidence}
        gauges={alert?.facts ? measured(alert.facts) : []}
        modelVersion={alert?.model_version ?? null}
      />
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-7" aria-busy="true" aria-label="Loading investigation">
      <div className="space-y-3">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-[34rem] max-w-full" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_23rem] xl:grid-cols-[minmax(0,1fr)_26rem]">
        <Skeleton className="h-96 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    </div>
  );
}

export default async function InvestigationPage({ params }: PageProps<"/investigations/[id]">) {
  const { id } = await params;
  const investigationId = /^[1-9]\d{0,14}$/.test(id) ? Number(id) : null;
  return (
    <PageContainer>
      {investigationId === null ? (
        <InvestigationNotFound />
      ) : (
        <Suspense fallback={<DetailSkeleton />}>
          <InvestigationView id={investigationId} />
        </Suspense>
      )}
    </PageContainer>
  );
}
