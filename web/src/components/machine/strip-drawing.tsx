import type { CSSProperties } from "react";

import type { Frame } from "./frames";

/** What a strip shows: a stretch of dataset time, and a range of pressure over a height in pixels. */
type StripRange = { start: number; end: number; low: number; high: number; height: number };

/** The drawing is this wide and stretched to its place. */
const WIDTH = 1000;
/** Under the line come the bars, this far below it. */
const BARS = { from: 6, to: 12 };

/** Contiguous frames, so a gap in the data stays a gap in the line. */
function runs(frames: Frame[]): Frame[][] {
  const result: Frame[][] = [];
  for (const frame of frames) {
    if (frame.afterGap || result.length === 0) result.push([]);
    result[result.length - 1].push(frame);
  }
  return result;
}

/** Where a stretch of time lies on a strip. */
export function stripPlace(from: number, to: number, { start, end }: { start: number; end: number }) {
  const at = (t: number) => ((t - start) / Math.max(end - start, 1)) * 100;
  return { left: `${at(from)}%`, width: `${at(to) - at(from)}%` };
}

/** Tank pressure as a line, a bar wherever the compressor was pumping, and the gaps in both. */
export function drawStrip(frames: Frame[], { start, end, low, high, height }: StripRange) {
  const x = (t: number) => (((t - start) / Math.max(end - start, 1)) * WIDTH).toFixed(1);
  const y = (bar: number) => (height - ((bar - low) / (high - low)) * height).toFixed(1);
  const stretches = runs(frames);
  const lines = stretches.map((run) => run.map((f, i) => `${i ? "L" : "M"}${x(f.t)} ${y(f.tankBar)}`).join(""));
  let pumping = "";
  for (const run of stretches) {
    let from: number | null = null;
    run.forEach((frame, i) => {
      const on = frame.load >= 0.5;
      if (on && from === null) from = frame.t;
      if (from !== null && (!on || i === run.length - 1)) {
        pumping += `M${x(from)} ${height + BARS.from}H${x(frame.t)}V${height + BARS.to}H${x(from)}Z`;
        from = null;
      }
    });
  }
  return {
    line: lines.join(""),
    area: stretches
      .map((run, i) => `${lines[i]}L${x(run[run.length - 1].t)} ${height}L${x(run[0].t)} ${height}Z`)
      .join(""),
    pumping,
    // The line stops where nothing was recorded. Unmarked, that looks like a mistake.
    gaps: frames.flatMap((frame, i) => (i > 0 && frame.afterGap ? [{ from: frames[i - 1].t, to: frame.t }] : [])),
  };
}

/** The colour under the line, for every drawing that names its id. */
export function StripFill({ id }: { id: string }) {
  return (
    <svg className="absolute size-0" aria-hidden>
      <linearGradient id={id} x2="0" y2="1">
        <stop offset="0" stopColor="var(--air)" stopOpacity="0.34" />
        <stop offset="1" stopColor="var(--air)" stopOpacity="0" />
      </linearGradient>
    </svg>
  );
}

export function StripDrawing({
  drawing: { line, area, pumping },
  height,
  fill,
}: {
  drawing: Pick<ReturnType<typeof drawStrip>, "line" | "area" | "pumping">;
  height: number;
  /** The id of the StripFill. */
  fill: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${height + BARS.to}`}
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
      fill="none"
      aria-hidden
    >
      <path d={area} fill={`url(#${fill})`} />
      <path d={line} stroke="var(--air)" strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <path d={pumping} fill="var(--air)" fillOpacity="0.75" />
    </svg>
  );
}

/** Hatched where nothing was recorded, and named where there is room. */
export function StripGap({ place }: { place: CSSProperties }) {
  return (
    <div
      aria-hidden
      className="@container absolute inset-y-0 bg-[repeating-linear-gradient(135deg,var(--stage-line)_0_1px,transparent_1px_7px)]"
      style={place}
    >
      <span className="hidden h-full items-center justify-center @min-[6rem]:flex">
        <span className="rounded-xs bg-stage px-1.5 text-[11px] leading-4 text-stage-muted">No readings</span>
      </span>
    </div>
  );
}
