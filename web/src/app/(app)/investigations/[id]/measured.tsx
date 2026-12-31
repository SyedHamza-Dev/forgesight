import { TriangleAlert } from "lucide-react";

import { AlertStrip } from "@/components/machine/alert-strip";
import { type Frame } from "@/components/machine/frames";
import { RangeLine } from "@/components/range-gauge";
import { formatDuration, measured } from "@/lib/alerts";
import type { AlertDetail } from "@/lib/types";

import { readable } from "./sources";

/** Readings that begin this soon before the alert count as "just before". */
const JUST_BEFORE = 10 * 60_000;

function Silence({ alert, silence }: { alert: AlertDetail; silence: { start: string; end: string } }) {
  const between = Date.parse(alert.started_at) - Date.parse(silence.end);
  return (
    <p className="flex items-baseline gap-2.5 text-sm text-pretty">
      <span className="size-2 shrink-0 translate-y-[-1px] rounded-full bg-ember" aria-hidden />
      <span>
        No readings for {formatDuration(silence.start, silence.end)}
        {between > JUST_BEFORE ? `, until ${formatDuration(silence.end, alert.started_at)} before the alert.` : " before the alert."}
      </span>
    </p>
  );
}

/** What the sensors say about the alert, without any interpretation. */
export function WhatHappened({
  alert,
  frames,
  start,
  end,
  missing,
}: {
  alert: AlertDetail;
  /** From start to end; empty when the readings are not stored any more. */
  frames: Frame[];
  start: number;
  end: number;
  /** What code could not collect. */
  missing: string[];
}) {
  const silence = alert.facts?.silence_before;
  return (
    <section aria-label="What happened" className="panel overflow-hidden">
      <div className="grid lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="glass @container space-y-4 p-5 sm:px-6">
          <h2 className="display text-base font-semibold">What happened</h2>
          {frames.length ? (
            <AlertStrip frames={frames} start={start} end={end} alert={{ from: alert.started_at, to: alert.ended_at }} />
          ) : (
            <p className="text-sm text-stage-muted">The readings of this alert&rsquo;s replay run are not stored any more.</p>
          )}
          {silence ? <Silence alert={alert} silence={silence} /> : null}
        </div>
        {alert.facts ? (
          <div className="flex flex-col gap-5 p-5 sm:px-6">
            <h2 className="display text-base font-semibold">Measured during the alert</h2>
            <dl className="flex flex-1 flex-col justify-evenly gap-5">
              {measured(alert.facts).map((m) => (
                <RangeLine key={m.key} measured={m} />
              ))}
            </dl>
            <p className="text-xs text-muted-foreground">Black line: February&rsquo;s limit</p>
          </div>
        ) : null}
      </div>
      {missing.length ? (
        <ul className="space-y-1.5 bg-warning-subtle px-5 py-3.5 text-meta text-warning-text sm:px-6">
          {missing.map((text) => (
            <li key={text} className="flex gap-2.5">
              <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden />
              {readable(text)}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
