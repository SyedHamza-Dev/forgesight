import { formatClock } from "@/components/timestamp";
import { formatDuration } from "@/lib/alerts";

import type { Frame } from "./frames";
import { StripDrawing, StripFill, StripGap, drawStrip, stripPlace } from "./strip-drawing";

const HEIGHT = 128;
/** A tank that is full, and the end of the scale above it (docs: the compressor stops at about 10 bar). */
const FULL_BAR = 10;
const HIGH_BAR = 11;
const FILL = "alert-strip-fill";

/**
 * The strip of the alert's replay, standing still and drawn as the tank sees it, from empty to
 * full: the hour before the alert, the alert, and the hour after.
 */
export function AlertStrip({
  frames,
  start,
  end,
  alert,
}: {
  /** In time order; at least one. */
  frames: Frame[];
  start: number;
  end: number;
  alert: { from: string; to: string };
}) {
  const range = { start, end };
  const drawing = drawStrip(frames, { ...range, low: 0, high: HIGH_BAR, height: HEIGHT });
  const from = Date.parse(alert.from);
  const to = Date.parse(alert.to);
  // A frame stands for the time until the next one, so a sliver at the edges is no gap.
  const sliver = (end - start) / 100;
  const edges = [
    { from: start, to: frames[0].t },
    { from: frames[frames.length - 1].t, to: end },
  ].filter((edge) => edge.to - edge.from > sliver);
  return (
    <div
      role="img"
      aria-label={`Tank pressure and pumping from ${formatClock(start)} to ${formatClock(end)}. The alert lasts from ${formatClock(from)} to ${formatClock(to)}.`}
    >
      <div className="relative ml-11 h-5 text-xs leading-4">
        <span className="absolute border-l border-ember pl-1.5 whitespace-nowrap text-ember" style={{ left: stripPlace(from, to, range).left }}>
          Alert, {formatDuration(alert.from, alert.to)}
        </span>
      </div>
      <div className="relative ml-11" style={{ height: HEIGHT + 12 }}>
        <StripFill id={FILL} />
        <div className="absolute inset-y-0 border-t-2 border-ember bg-ember/12" style={stripPlace(from, to, range)} />
        {[...drawing.gaps, ...edges].map((gap) => (
          <StripGap key={gap.from} place={stripPlace(gap.from, gap.to, range)} />
        ))}
        {[
          { label: "Full", bar: FULL_BAR },
          { label: "Empty", bar: 0 },
        ].map(({ label, bar }) => (
          <div
            key={label}
            className="absolute inset-x-0 border-t border-dashed border-stage-line"
            style={{ top: HEIGHT * (1 - bar / HIGH_BAR) }}
          >
            <span className="absolute right-full -translate-y-1/2 pr-2 text-[11px] leading-4 text-stage-muted">{label}</span>
          </div>
        ))}
        <StripDrawing drawing={drawing} height={HEIGHT} fill={FILL} />
      </div>
      <div className="mt-1.5 ml-11 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-stage-muted">
        <span className="numeric">{formatClock(start)}</span>
        <span className="@max-md:order-last @max-md:-ml-11 @max-md:w-[calc(100%+2.75rem)]">
          Line: air in the tank. Bar: compressor pumping.
        </span>
        <span className="numeric">{formatClock(end)}</span>
      </div>
    </div>
  );
}
