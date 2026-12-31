"use client";

import Link from "next/link";
import { Fragment } from "react";

import { formatUtc } from "@/components/timestamp";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type TimelineTone = "alert" | "past" | "reported" | "gap";
/** With `href`, the event is a link, for example to the alert it shows. */
export type TimelineEvent = {
  from: number;
  to: number;
  label: string;
  href?: string;
  /** Overrides the lane's tone, for example for an alert that is still active. */
  tone?: TimelineTone;
};
export type TimelineLane = {
  name: string;
  tone: TimelineTone;
  events: TimelineEvent[];
};

const TONE = {
  alert: "bg-critical",
  /** An alert that is over. Red is kept for what needs a person now. */
  past: "bg-brand",
  reported: "bg-foreground",
  // Hatched, so a gap never reads as a measured state.
  gap: "bg-[repeating-linear-gradient(135deg,var(--border-strong)_0_2px,transparent_2px_5px)] ring-1 ring-inset ring-border-strong",
} as const;

/** With more events than this, Tab would take too many presses to get past the timeline. */
const MAX_TAB_STOPS = 24;

/**
 * Lanes of time windows on one shared axis. Lane names carry identity, not colour alone.
 * Reported periods also run through the other lanes, to show which events fall inside them.
 * An event that begins before the axis or ends after it is drawn up to the edge.
 */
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
  const pos = (t: number) => ((Math.min(end, Math.max(start, t)) - start) / (end - start)) * 100;
  const place = (e: TimelineEvent) => ({ left: `${pos(e.from)}%`, width: `${pos(e.to) - pos(e.from)}%` });
  const reported = lanes.flatMap((lane) => (lane.tone === "reported" ? lane.events : []));
  const tabbable = lanes.reduce((sum, lane) => sum + lane.events.length, 0) <= MAX_TAB_STOPS;

  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs sm:grid-cols-[8.5rem_minmax(0,1fr)]">
      {reported.length ? (
        <div aria-hidden className="relative col-start-2" style={{ gridRow: `1 / span ${lanes.length}` }}>
          {reported.map((e) => (
            <div key={e.from} className="absolute inset-y-0 min-w-1.5 rounded-xs bg-warning/30" style={place(e)} />
          ))}
        </div>
      ) : null}
      {lanes.map((lane, i) => (
        <Fragment key={lane.name}>
          <p className="col-start-1 self-center leading-tight" style={{ gridRow: i + 1 }}>
            {lane.name} <span className="numeric text-muted-foreground">{lane.events.length}</span>
          </p>
          <div className="relative col-start-2 h-8 rounded-md bg-foreground/[0.035]" style={{ gridRow: i + 1 }}>
            {lane.events.map((e) => {
              const props = {
                "aria-label": `${lane.name}: ${e.label}, ${formatUtc(new Date(e.from), { seconds: false })} to ${formatUtc(new Date(e.to), { seconds: false })}`,
                tabIndex: tabbable ? undefined : -1,
                // A wider hit area than the mark, which can be a few pixels.
                className: cn(
                  "absolute inset-y-1.5 min-w-1 rounded-xs outline-none transition-[scale] duration-150 before:absolute before:-inset-x-1 before:-inset-y-1.5 hover:z-10 hover:scale-y-125 focus-visible:z-10 focus-visible:ring-3 focus-visible:ring-ring/60",
                  TONE[e.tone ?? lane.tone],
                ),
                style: place(e),
              };
              return (
                <Tooltip key={e.from}>
                  <TooltipTrigger asChild>
                    {e.href ? <Link href={e.href} {...props} /> : <button type="button" {...props} />}
                  </TooltipTrigger>
                  <TooltipContent className="max-w-none flex-col items-start gap-0.5">
                    <p className="font-medium">{e.label}</p>
                    <p className="numeric whitespace-nowrap text-stage-muted">
                      {formatUtc(new Date(e.from), { seconds: false })} to {formatUtc(new Date(e.to), { seconds: false })}
                    </p>
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        </Fragment>
      ))}
      <div className="relative col-start-2 h-5" style={{ gridRow: lanes.length + 1 }}>
        {ticks.map((tick) => (
          <span
            key={tick.t}
            className="numeric absolute top-0.5 -translate-x-1/2 text-[11px] text-muted-foreground"
            style={{ left: `${pos(tick.t)}%` }}
          >
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  );
}
