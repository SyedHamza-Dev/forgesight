"use client";

import Link from "next/link";

import { formatUtc } from "@/components/timestamp";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** With `href`, the event is a link, for example to the alert it shows. */
export type TimelineEvent = { from: number; to: number; label: string; href?: string };
export type TimelineLane = {
  name: string;
  tone: "alert" | "reported" | "gap";
  events: TimelineEvent[];
};

const TONE = {
  alert: "bg-critical",
  reported: "bg-foreground/75",
  // Hatched, so a gap never reads as a measured state.
  gap: "bg-[repeating-linear-gradient(135deg,var(--border-strong)_0_2px,transparent_2px_5px)] ring-1 ring-inset ring-border-strong",
} as const;

/** Lanes of time windows on one shared axis. Lane names carry identity, not colour alone. */
export function EventTimeline({
  start,
  end,
  lanes,
  ticks,
}: {
  start: number;
  end: number;
  lanes: TimelineLane[];
  ticks: { t: number; label: string }[];
}) {
  const pos = (t: number) => ((t - start) / (end - start)) * 100;

  return (
    <div className="grid grid-cols-[9rem_1fr] gap-y-2 text-xs">
      {lanes.map((lane) => (
        <div key={lane.name} className="contents">
          <p className="self-center pr-3 text-muted-foreground">
            {lane.name}
            <span className="numeric ml-1.5">{lane.events.length}</span>
          </p>
          <div className="relative h-6 rounded-sm bg-subtle">
            {lane.events.map((e) => {
              const props = {
                "aria-label": `${lane.name}: ${e.label}, ${formatUtc(new Date(e.from), { seconds: false })} to ${formatUtc(new Date(e.to), { seconds: false })}`,
                className: cn(
                  "absolute inset-y-1 min-w-1 rounded-xs outline-none hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/50",
                  TONE[lane.tone],
                ),
                style: { left: `${pos(e.from)}%`, width: `${Math.max(pos(e.to) - pos(e.from), 0.4)}%` },
              };
              return (
              <Tooltip key={e.from}>
                <TooltipTrigger asChild>
                  {e.href ? <Link href={e.href} {...props} /> : <button type="button" {...props} />}
                </TooltipTrigger>
                <TooltipContent className="max-w-none">
                  <p className="font-medium">{e.label}</p>
                  <p className="numeric whitespace-nowrap opacity-80">
                    {formatUtc(new Date(e.from), { seconds: false })} → {formatUtc(new Date(e.to), { seconds: false })}
                  </p>
                </TooltipContent>
              </Tooltip>
              );
            })}
          </div>
        </div>
      ))}
      <div />
      <div className="relative h-4 border-t border-chart-axis">
        {ticks.map((tick) => (
          <span
            key={tick.t}
            className="numeric absolute top-1 -translate-x-1/2 text-[11px] text-muted-foreground"
            style={{ left: `${pos(tick.t)}%` }}
          >
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  );
}
