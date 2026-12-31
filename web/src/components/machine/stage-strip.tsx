import { type KeyboardEvent, useId, useMemo } from "react";

import { formatClock } from "@/components/timestamp";
import { cn } from "@/lib/utils";

import type { Frame } from "./frames";
import { StripDrawing, StripFill, StripGap, drawStrip, stripPlace } from "./strip-drawing";

/** A moment worth a label on the strip and a sentence under the picture. */
export type Chapter = {
  /** Dataset time, in milliseconds. */
  t: number;
  /** A few words for the strip. */
  label: string;
  text: string;
  /** The value the sentence is about: it turns amber. */
  focus?: "oil" | "tank" | "activity";
};

/** A period to shade, such as an alert. Null: it goes on. */
export type Shade = { from: number; to: number | null; label: string };

const HEIGHT = 44;
/** In percent of the strip's width. */
const MIN_LABEL_GAP = 9;

/**
 * The replay's timeline: tank pressure as a line, and under it a bar wherever the compressor
 * was pumping. Stripes are a machine that rests between runs; a solid bar is one that never
 * stops. With `onSeek` the whole strip is a slider over dataset time; without it, only a picture.
 */
export function StageStrip({
  frames,
  current,
  chapters,
  shade,
  valueText,
  onSeek,
}: {
  frames: Frame[];
  current: Frame;
  chapters: Chapter[];
  shade: Shade[];
  valueText: string;
  onSeek?: (t: number) => void;
}) {
  const id = useId();
  const start = frames[0].t;
  const end = frames[frames.length - 1].t;
  const at = (t: number) => ((t - start) / Math.max(end - start, 1)) * 100;

  const { drawing, low, high } = useMemo(() => {
    const values = frames.map((f) => f.tankBar);
    const low = Math.min(...values) - 0.3;
    const high = Math.max(...values) + 0.3;
    return { low, high, drawing: drawStrip(frames, { start, end, low, high, height: HEIGHT }) };
  }, [frames, start, end]);

  /** One frame at a time: the browser's own steps are even in time, and frames are not. */
  function onKeyDown(event: KeyboardEvent) {
    const index = frames.indexOf(current);
    const page = Math.max(1, Math.round(frames.length / 10));
    const targets: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      PageDown: index - page,
      PageUp: index + page,
      Home: 0,
      End: frames.length - 1,
    };
    if (!onSeek || !(event.key in targets)) return;
    event.preventDefault();
    onSeek(frames[Math.min(frames.length - 1, Math.max(0, targets[event.key]))].t);
  }

  // A label that would run into the one before it is left out; its sentence still appears.
  const labelled: Chapter[] = [];
  for (const chapter of chapters) {
    const before = labelled[labelled.length - 1];
    if (!before || at(chapter.t) - at(before.t) >= MIN_LABEL_GAP) labelled.push(chapter);
  }

  // Only the part of each period that the strip shows.
  const periods = shade.flatMap(({ from, to, label }) => {
    const first = Math.max(start, from);
    const last = Math.min(end, to ?? end);
    return last > first ? [{ key: from, label, place: stripPlace(first, last, { start, end }) }] : [];
  });

  const now = at(current.t);
  const chart = <StripDrawing drawing={drawing} height={HEIGHT} fill={`${id}fill`} />;

  return (
    <div className="relative">
      {chapters.length ? (
        <ul className="relative hidden h-6 text-xs @2xl:block" aria-hidden>
          {labelled.map((chapter) => {
            const i = chapters.indexOf(chapter);
            const reached = current.t >= chapter.t && (i === chapters.length - 1 || current.t < chapters[i + 1].t);
            return (
              <li
                key={chapter.t}
                style={{ left: `${at(chapter.t)}%` }}
                className={cn(
                  "absolute top-0 -translate-x-px border-l pl-1.5 leading-4 whitespace-nowrap transition-colors duration-300",
                  reached ? "border-stage-foreground text-stage-foreground" : "border-stage-line text-stage-muted",
                )}
              >
                {chapter.label}
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="relative h-14 rounded-md has-focus-visible:ring-3 has-focus-visible:ring-air/60">
        <StripFill id={`${id}fill`} />
        {periods.map((period) => (
          <div
            key={period.key}
            aria-hidden
            className="absolute -inset-y-1 rounded-xs border-t-2 border-ember bg-ember/12"
            style={period.place}
          />
        ))}
        {drawing.gaps.map(({ from, to }) => (
          <StripGap key={to} place={stripPlace(from, to, { start, end })} />
        ))}
        <div aria-hidden className="absolute inset-0 opacity-35">
          {chart}
        </div>
        <div aria-hidden className="absolute inset-0" style={{ clipPath: `inset(-4px ${100 - now}% -4px 0)` }}>
          {chart}
        </div>
        {periods.map((period) => (
          <div key={period.key} aria-hidden className="@container absolute -inset-y-1" style={period.place}>
            <span className="absolute top-1.5 right-3 hidden rounded-xs bg-stage/85 px-1 text-[11px] leading-4 text-ember @min-[8rem]:block">
              {period.label}
            </span>
          </div>
        ))}
        <div aria-hidden className="absolute -inset-y-1 w-px bg-stage-foreground/80" style={{ left: `${now}%` }}>
          <span
            className={cn(
              "absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-stage-foreground",
              // A ring says "take me and drag me".
              onSeek ? "size-2.5 ring-4 ring-stage-foreground/20" : "size-2",
            )}
            style={{ top: `${4 + (HEIGHT / 56) * 56 * (1 - (current.tankBar - low) / (high - low))}px` }}
          />
        </div>
        {onSeek ? (
          <input
            type="range"
            aria-label="Time in the replay"
            aria-valuetext={valueText}
            min={start}
            max={end}
            step={1000}
            value={current.t}
            onChange={(event) => onSeek(Number(event.target.value))}
            onKeyDown={onKeyDown}
            className="absolute -inset-y-1 left-0 h-16 w-full cursor-pointer opacity-0"
          />
        ) : null}
      </div>
      <div className={cn("mt-1.5 flex justify-between text-xs text-stage-muted numeric", !onSeek && "short:hidden")} aria-hidden>
        <span>{formatClock(start)}</span>
        <span className="hidden @lg:inline">Line: tank pressure. Bar: compressor pumping.</span>
        <span>{formatClock(end)}</span>
      </div>
    </div>
  );
}
