import { SearchX, Wrench } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AutoRefresh } from "@/components/auto-refresh";
import { framesFrom } from "@/components/machine/frames";
import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { TicketStatusBadge } from "@/components/ticket-marks";
import { When, formatClock, formatDay } from "@/components/timestamp";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { alertHeadline } from "@/lib/alerts";
import { NotFound, getCurrentUser, serverApi } from "@/lib/server/session";
import type { AlertDetail, Investigation, SeriesResponse, TicketSummary } from "@/lib/types";

import { Answer } from "./answer";
import { CreateTicket } from "./create-ticket";
import { AllEvidence, HowItGotHere } from "./details";
import { Ideas } from "./ideas";
import { WhatHappened } from "./measured";

export const metadata: Metadata = { title: "Investigation" };

const REFRESH_SECONDS = 5;
const HOUR = 3600_000;
const READING_BUCKETS = 240;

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

/** The machine assignment can be removed between two requests. */
function unlessGone(error: unknown): null {
  if (error instanceof NotFound) return null;
  throw error;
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
    serverApi<AlertDetail>(`/alerts/${investigation.alert_id}`).catch(unlessGone),
  ]);
  const start = alert ? Date.parse(alert.started_at) - HOUR : 0;
  const end = alert ? Date.parse(alert.ended_at) + HOUR : 0;
  const series = alert
    ? await serverApi<SeriesResponse | null>(
        `/machines/${encodeURIComponent(alert.machine_id)}/series?${new URLSearchParams({
          start: new Date(start).toISOString(),
          end: new Date(end).toISOString(),
          buckets: String(READING_BUCKETS),
          run: alert.replay_run_id,
        })}`,
      ).catch(unlessGone)
    : null;
  const { package: evidence, explanation } = investigation;
  const waiting = explanation.status === "pending" || explanation.status === "running";
  const ticket = tickets[0];
  const engineer = user.role !== "operator";

  return (
    <div className="space-y-6">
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
          ) : engineer ? (
            <CreateTicket investigationId={investigation.id} />
          ) : null
        }
      />
      {alert ? <Answer review={alert.review} /> : null}
      {alert ? (
        <WhatHappened
          alert={alert}
          frames={series ? framesFrom(series) : []}
          start={start}
          end={end}
          missing={evidence.missing}
        />
      ) : null}
      <Ideas explanation={explanation} evidence={evidence} />
      {engineer && !waiting && alert && alert.status !== "resolved" ? (
        <p className="text-meta text-muted-foreground">
          Found the reason?{" "}
          <Link
            href={`/alerts/${alert.id}`}
            className="font-medium text-brand-text underline-offset-2 hover:underline focus-visible:underline"
          >
            Resolve the alert
          </Link>{" "}
          with a note. It then stands at the top of this page, as the answer.
        </p>
      ) : null}
      <AllEvidence evidence={evidence} modelVersion={alert?.model_version ?? null} />
      {explanation.status === "done" ? <HowItGotHere explanation={explanation} /> : null}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading investigation">
      <div className="space-y-3">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-[34rem] max-w-full" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="panel grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="glass h-64 opacity-90" />
        <div className="h-64" />
      </div>
      <Skeleton className="h-72 rounded-xl" />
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
