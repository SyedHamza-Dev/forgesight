"use client";

import { type ReactNode, useState } from "react";

import { formatClock, formatDay } from "@/components/timestamp";
import { type Sensor, SENSORS, fixed } from "@/lib/sensors";
import type { LatestReading } from "@/lib/types";
import { cn } from "@/lib/utils";

import { type Frame, type Sample, sampleOf } from "./frames";
import type { Part } from "./machine-picture";
import { type Shade, StageView, useReplay } from "./machine-stage";
import { PARTS } from "./parts";
import { type Feed, useArrivingFrames } from "./use-arriving";

/** Three columns of parts, about equally long; on a phone they follow one another. */
const COLUMNS: { parts: Part[]; className: string }[] = [
  { parts: ["motor", "separator", "panel"], className: "" },
  { parts: ["compressor"], className: "" },
  { parts: ["dryer", "tank"], className: "md:max-lg:col-span-2 md:max-lg:grid md:max-lg:grid-cols-2" },
];

const describe = (sensor: Sensor) =>
  sensor.kind === "value" ? sensor.measurement.description : sensor.signal.description;

function SensorValue({ sensor, sample }: { sensor: Sensor; sample: Sample }) {
  if (sensor.kind === "value") {
    const { key, unit, digits } = sensor.measurement;
    const value = sample.readings[key];
    if (value === undefined) return <span className="text-muted-foreground">No data</span>;
    return (
      <>
        <span className="font-medium">{fixed(value, digits)}</span>{" "}
        <span className="text-xs text-muted-foreground">{unit}</span>
      </>
    );
  }
  const share = sample.signals[sensor.signal.key];
  if (share === undefined) return <span className="text-muted-foreground">No data</span>;
  const active = share >= 0.5;
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cn("font-medium", !active && "font-normal text-muted-foreground")}>
        {sensor.signal.states[active ? 0 : 1]}
      </span>
      <span
        className={cn("size-2 rounded-full transition-colors duration-200", active ? "bg-brand" : "bg-border-strong")}
        aria-hidden
      />
    </span>
  );
}

/**
 * The machine and all its sensors at the same moment. Each sensor stands under the part it
 * belongs to; pointing at one lights that part, and pointing at a part lights its sensors.
 */
export function MachineExplorer({
  frames: stored,
  bucketSeconds,
  latest,
  limits,
  shade,
  feed,
  children,
}: {
  /** With every sensor (`framesFrom(series, { all: true })`). */
  frames: Frame[];
  /** The time one stored frame covers. */
  bucketSeconds: number;
  latest: LatestReading;
  limits: { oilHighC: number; tankLowBar: number } | null;
  shade: Shade[];
  feed: Feed;
  /** Shown on the glass, above the picture. */
  children?: ReactNode;
}) {
  const { frames, receiving } = useArrivingFrames(stored, feed);
  const replay = useReplay(frames, { seconds: 20, follow: receiving });
  const [pointed, setPointed] = useState<{ part: Part; note?: string } | null>(null);
  const frame = replay.frames[replay.index];
  const period = feed.hours === 1 ? "last hour" : `last ${feed.hours} hours`;
  // At rest: the newest reading itself, not the average of the last minute.
  const newest = replay.atRest && !replay.following;
  const sample: Sample = newest || !frame.all ? sampleOf(latest) : frame.all;
  const time = newest ? Date.parse(latest.event_time) : frame.t;
  const kind = replay.atRest ? "Newest reading," : bucketSeconds >= 60 ? "Average of the minute at" : "Reading at";

  return (
    <div className="space-y-6">
      <section aria-label="Replay of the last hours" className="glass animate-rise rounded-2xl p-5 shadow-md sm:p-7">
        <StageView
          replay={replay}
          part={pointed?.part ?? null}
          onPart={(part) => setPointed(part && { part })}
          note={pointed?.note}
          limits={limits}
          shade={shade}
          receiving={receiving}
          playLabel={`Play the ${period}`}
          playing={`The ${period} in fast motion. Every reading below follows.`}
        >
          {children}
        </StageView>
      </section>

      <section aria-label="Sensors" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="display text-lg font-semibold">All sensors</h2>
          <p className="numeric text-meta text-muted-foreground">
            {replay.atRest
              ? `${kind} ${formatDay(time)}, ${formatClock(time)}`
              : `${kind} ${formatClock(time)}, ${formatDay(time)}`}
          </p>
        </div>
        <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
          {COLUMNS.map(({ parts, className }) => (
            <div key={parts.join()} className={cn("space-y-4 md:max-lg:gap-4", className, className && "md:max-lg:space-y-0")}>
              {parts.map((part) => (
                <section
                  key={part}
                  aria-label={PARTS[part].name}
                  onPointerLeave={() => setPointed(null)}
                  className={cn(
                    "panel overflow-hidden pb-2 transition-shadow duration-200",
                    pointed?.part === part && "shadow-[0_0_0_1.5px_var(--brand),var(--shadow-sm)]",
                  )}
                >
                  <h3
                    className="px-5 pt-4 pb-1 text-meta font-medium text-brand-text"
                    onPointerEnter={() => setPointed({ part })}
                  >
                    {PARTS[part].name}
                  </h3>
                  <dl>
                    {SENSORS[part].map((sensor) => (
                      <div
                        key={sensor.code ?? sensor.name}
                        title={describe(sensor)}
                        onPointerEnter={() =>
                          setPointed({ part, note: `${sensor.code ?? sensor.name}: ${describe(sensor)}` })
                        }
                        className="flex items-baseline justify-between gap-4 px-5 py-1.5 hover:bg-subtle"
                      >
                        <dt className="min-w-0">
                          {sensor.name}
                          {sensor.code ? <span className="ml-1.5 text-xs text-muted-foreground">{sensor.code}</span> : null}
                        </dt>
                        <dd className="numeric shrink-0">
                          <SensorValue sensor={sensor} sample={sample} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
