import { Loader2, Plus, ScrollText, Search } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { AlertStatusBadge, UnusualMarks } from "@/components/alert-items";
import { Wordmark } from "@/components/brand-mark";
import { TimeSeriesChart, type Point } from "@/components/charts/time-series-chart";
import { ChartCard } from "@/components/charts/chart-card";
import { Fold } from "@/components/fold";
import { MachinePicture, type MachineState } from "@/components/machine/machine-picture";
import { PageHeader, Section } from "@/components/page-header";
import { RangeGauge } from "@/components/range-gauge";
import { RoleMark } from "@/components/role-mark";
import { EmptyState, ErrorState, ForbiddenState } from "@/components/states";
import { TicketPriorityMark, TicketStatusBadge } from "@/components/ticket-marks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { Measured } from "@/lib/alerts";
import { ROLES } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Design system" };

// Everything on this page is made up, to show the parts. The app itself only shows real data.

const REST: MachineState = { load: 0, motorOn: false, oilC: 54, tankBar: 9.1, panelBar: 9.1, towerTwo: 0, tankLow: false };
const MACHINES: { name: string; moving: boolean; state: MachineState }[] = [
  { name: "At rest", moving: false, state: REST },
  { name: "Under load", moving: true, state: { ...REST, load: 1, motorOn: true, oilC: 62, towerTwo: 1 } },
  { name: "Hot oil, low tank", moving: true, state: { ...REST, load: 1, motorOn: true, oilC: 84, tankBar: 6.4, panelBar: 6.3, tankLow: true } },
];

const COLOURS: [meaning: string, tokens: string[]][] = [
  ["Moving air, links, focus", ["brand-subtle", "brand", "brand-text", "air"]],
  ["Outside the normal range", ["warning-subtle", "warning", "warning-text", "ember"]],
  ["An alert that is active now", ["critical-subtle", "critical", "critical-text"]],
  ["Text a language model wrote", ["generated-subtle", "generated", "generated-text"]],
  ["Paper and ink", ["background", "card", "border", "muted-foreground", "foreground"]],
  ["The dark glass", ["stage", "stage-raised", "stage-line", "stage-muted"]],
  ["Chart series, in this order", ["series-1", "series-2", "series-3"]],
];

const TYPE: [use: string, className: string, sample: string][] = [
  ["Page title", "display text-[1.75rem] leading-tight font-semibold", "The oil ran hot"],
  ["Section", "display text-lg font-semibold", "What was unusual"],
  ["Text", "text-sm", "Readings are replayed from a public dataset recorded in 2020."],
  ["Detail", "text-meta text-muted-foreground", "15 Jul 2020, 14:32"],
  ["Readout", "display numeric text-[1.75rem] font-semibold", "8.92 bar"],
  ["Identifier", "code", "compressor-001"],
];

const GAUGES: Measured[] = [
  { key: "load", label: "Time spent pumping", value: 0.7, shown: "70", unit: "%", max: 1, limit: { value: 0.13, shown: "13" } },
  { key: "oil", label: "Hottest oil", value: 62.7, shown: "62.7", unit: "°C", max: 100, limit: { value: 66.3, shown: "66.3" } },
  { key: "tank", label: "Lowest tank pressure", value: 2.15, shown: "2.15", unit: "bar", max: 11, limit: { value: 7.9, shown: "7.90" } },
];

const POINTS: Point[] = Array.from({ length: 60 }, (_, i) => ({
  t: Date.UTC(2020, 1, 1, 0, i),
  // One gap, to show that a line breaks where nothing was measured.
  tank: i > 38 && i < 44 ? null : 9 + Math.sin(i / 5) * 0.9,
}));
const SERIES = [{ key: "tank", name: "Air tank", color: "var(--series-1)" }];

function Sample({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className="panel space-y-3 p-5">
      <p className="text-meta text-muted-foreground">{label}</p>
      <div className={cn("flex flex-wrap items-center gap-3", className)}>{children}</div>
    </div>
  );
}

export default function DesignSystemPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className="mx-auto w-full max-w-6xl space-y-12 px-6 py-10">
      <PageHeader
        title="Design system"
        description="A compressor has a sight glass: a small window that shows what happens inside. The machine is always behind dark glass, and everything around it stays quiet. Development only, with made-up values."
        actions={<Wordmark />}
      />

      <Section title="The machine" description="It moves only while a replay plays or readings arrive.">
        <div className="grid gap-4 lg:grid-cols-3">
          {MACHINES.map(({ name, moving, state }) => (
            <figure key={name} className="glass space-y-3 rounded-2xl p-5">
              <MachinePicture state={state} moving={moving} />
              <figcaption className="text-meta text-stage-muted">{name}</figcaption>
            </figure>
          ))}
        </div>
      </Section>

      <Section title="Colour" description="Each colour has one meaning.">
        <ul className="panel divide-y">
          {COLOURS.map(([meaning, tokens]) => (
            <li key={meaning} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
              <span className="w-56 shrink-0">{meaning}</span>
              {tokens.map((token) => (
                <span key={token} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="size-6 rounded-md ring-1 ring-foreground/10" style={{ background: `var(--${token})` }} />
                  {token}
                </span>
              ))}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Type" description="Archivo, set a little wider for headings and readouts.">
        <dl className="panel divide-y">
          {TYPE.map(([use, className, sample]) => (
            <div key={use} className="grid grid-cols-[7rem_minmax(0,1fr)] items-baseline gap-4 px-5 py-3">
              <dt className="text-meta text-muted-foreground">{use}</dt>
              <dd className={className}>{sample}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="Controls" description="One main action per page.">
        <div className="grid gap-4 md:grid-cols-2">
          <Sample label="Buttons">
            <Button>
              <Plus /> Main action
            </Button>
            <Button variant="outline">Other action</Button>
            <Button variant="ghost">Quiet</Button>
            <Button variant="destructive">Destructive</Button>
            <Button disabled>
              <Loader2 className="animate-spin" /> Saving
            </Button>
            <Button variant="outline" size="icon" aria-label="Search">
              <Search />
            </Button>
          </Sample>
          <Sample label="Marks">
            <AlertStatusBadge status="new" />
            <AlertStatusBadge status="resolved" />
            <Badge variant="critical">Active</Badge>
            <TicketStatusBadge status="in_progress" />
            <TicketPriorityMark priority="high" />
            <UnusualMarks unusual={["load", "tank"]} />
            {ROLES.map((role) => (
              <RoleMark key={role} role={role} />
            ))}
          </Sample>
          <Sample label="Fields" className="block space-y-4">
            <div className="space-y-2">
              <Label htmlFor="design-title">Title</Label>
              <Input id="design-title" placeholder="Check the oil cooler" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="design-note">Note</Label>
              <Textarea id="design-note" rows={2} aria-invalid aria-describedby="design-note-error" />
              <p id="design-note-error" className="text-xs text-critical-text">
                Write what was checked and found.
              </p>
            </div>
          </Sample>
          <Fold title="Detail on demand" summary="Closed until somebody wants it." className="self-start">
            <p>The summary line already says the point.</p>
          </Fold>
        </div>
      </Section>

      <Section title="Data" description="A value, whether it is usual, and the same numbers as a table.">
        <div className="grid gap-4 md:grid-cols-3">
          {GAUGES.map((measured) => (
            <RangeGauge key={measured.key} measured={measured} />
          ))}
        </div>
        <ChartCard title="Tank pressure" unit="bar" series={SERIES} data={POINTS} digits={2}>
          <TimeSeriesChart
            label="Tank pressure over one made-up hour"
            data={POINTS}
            series={SERIES}
            unit="bar"
            digits={2}
            bands={[{ from: Date.UTC(2020, 1, 1, 0, 20), to: Date.UTC(2020, 1, 1, 0, 30), label: "Alert", tone: "alert" }]}
          />
        </ChartCard>
      </Section>

      <Section title="States" description="Loading, empty, failed, not allowed.">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="panel space-y-3 p-5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
          <div className="panel">
            <EmptyState icon={ScrollText} title="Nothing here yet" description="What will appear, and what makes it appear." className="py-8" />
          </div>
          <div className="panel">
            <ErrorState
              title="This page could not be loaded"
              description="What to do next."
              requestId="7734a8a283ee4bbf81835a18c8a54af2"
              action={
                <Button variant="outline" size="sm">
                  Try again
                </Button>
              }
              className="py-8"
            />
          </div>
          <div className="panel">
            <ForbiddenState className="py-8" />
          </div>
        </div>
      </Section>
    </main>
  );
}
