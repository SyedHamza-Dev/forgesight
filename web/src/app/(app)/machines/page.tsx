import { ChevronRight, Gauge } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FeedStatus } from "@/components/feed-status";
import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Timestamp } from "@/components/timestamp";
import { Skeleton } from "@/components/ui/skeleton";
import { serverApi } from "@/lib/server/session";
import type { MachineSummary } from "@/lib/types";

export const metadata: Metadata = { title: "Machines" };

async function MachineList() {
  const machines = await serverApi<MachineSummary[]>("/machines");
  if (machines.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border-strong">
        <EmptyState
          icon={Gauge}
          title="No machines assigned to you"
          description="Ask an administrator to assign the machines you work on."
        />
      </div>
    );
  }
  return (
    <ul className="divide-y rounded-md border bg-background shadow-xs">
      {machines.map((machine) => (
        <li key={machine.id}>
          <Link
            href={`/machines/${encodeURIComponent(machine.id)}`}
            className="flex items-center gap-4 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{machine.name}</p>
              <p className="numeric text-xs text-muted-foreground">{machine.id}</p>
            </div>
            <div className="hidden text-right sm:block">
              <p className="text-xs text-muted-foreground">Last data received</p>
              {machine.last_received_at ? (
                <Timestamp value={machine.last_received_at} className="text-muted-foreground" />
              ) : (
                <p className="text-meta text-muted-foreground">Never</p>
              )}
            </div>
            <FeedStatus lastReceivedAt={machine.last_received_at} stale={machine.stale} />
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function MachinesPage() {
  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Machines"
        description="Equipment you can see, and whether its readings are arriving."
      />
      <Suspense
        fallback={<Skeleton className="h-16 w-full" aria-busy="true" aria-label="Loading machines" />}
      >
        <MachineList />
      </Suspense>
    </PageContainer>
  );
}
