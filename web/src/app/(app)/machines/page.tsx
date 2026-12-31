import { ArrowRight, CircleCheck, Siren } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { NoMachines } from "@/components/empty-machine";
import { FeedStatus } from "@/components/feed-status";
import { MachinePicture } from "@/components/machine/machine-picture";
import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { When } from "@/components/timestamp";
import { Skeleton } from "@/components/ui/skeleton";
import { serverApi } from "@/lib/server/session";
import type { AlertSummary, LatestReading, MachineSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Machines" };

/** The machine as its newest reading shows it; it stands still, because nothing plays here. */
function Picture({ latest }: { latest: LatestReading | null }) {
  const readings = latest?.readings ?? {};
  const signals = latest?.signals ?? {};
  return (
    <MachinePicture
      state={{
        load: signals.dv_electric ? 1 : 0,
        motorOn: (readings.motor_current_a ?? 0) >= 1,
        oilC: readings.oil_temperature_c ?? 0,
        tankBar: readings.reservoirs_bar ?? 0,
        panelBar: readings.tp3_bar ?? 0,
        towerTwo: signals.towers ? 1 : 0,
        tankLow: false,
      }}
      moving={false}
      highlight={null}
    />
  );
}

async function MachineCard({ machine, wide }: { machine: MachineSummary; wide: boolean }) {
  const path = encodeURIComponent(machine.id);
  const [latest, newest] = await Promise.all([
    serverApi<LatestReading | null>(`/machines/${path}/latest`),
    serverApi<AlertSummary[]>(`/alerts?machine_id=${path}&limit=20`),
  ]);
  const active = newest.filter((a) => a.active).length;
  return (
    <Link
      href={`/machines/${path}`}
      className={cn(
        "group panel block overflow-hidden transition-shadow duration-200 outline-none hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/40",
        wide && "lg:grid lg:grid-cols-[1.9fr_1fr]",
      )}
    >
      <div className={cn("glass px-6 pt-7 pb-5", wide && "lg:px-10 lg:py-9")}>
        <Picture latest={latest} />
      </div>
      <div className={cn("flex items-start gap-4 p-5", wide && "lg:self-center lg:p-8")}>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="space-y-0.5">
            <h2 className="display text-lg leading-6 font-semibold">{machine.name}</h2>
            <p className="text-meta text-muted-foreground">
              <span className="code">{machine.id}</span>
              {latest ? (
                <>
                  , last reading <When value={latest.event_time} />
                </>
              ) : null}
            </p>
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-meta">
            <FeedStatus lastReceivedAt={machine.last_received_at} stale={machine.stale} />
            {active ? (
              <span className="flex items-center gap-1.5 text-critical-text">
                <Siren className="size-4" aria-hidden /> {active === 1 ? "1 active alert" : `${active} active alerts`}
              </span>
            ) : latest ? (
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <CircleCheck className="size-4" aria-hidden /> No active alert
              </span>
            ) : null}
          </p>
        </div>
        <ArrowRight
          className="mt-1 size-4.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden
        />
      </div>
    </Link>
  );
}

async function MachineList() {
  const machines = await serverApi<MachineSummary[]>("/machines");
  if (machines.length === 0) return <NoMachines />;
  return (
    <ul className={cn("grid gap-5", machines.length > 1 && "lg:grid-cols-2")}>
      {machines.map((machine) => (
        <li key={machine.id}>
          <MachineCard machine={machine} wide={machines.length === 1} />
        </li>
      ))}
    </ul>
  );
}

export default function MachinesPage() {
  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Machines" description="The equipment you may see." />
      <Suspense
        fallback={
          <div aria-busy="true" aria-label="Loading machines">
            <Skeleton className="h-64 rounded-xl" />
          </div>
        }
      >
        <MachineList />
      </Suspense>
    </PageContainer>
  );
}
