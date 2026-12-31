"use client";

import { ArrowDown, ArrowUp, ArrowRightToLine, Equal, type LucideIcon, Pause, Play } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";

import { formatClock, formatDay } from "@/components/timestamp";
import { fixed } from "@/lib/sensors";
import { cn } from "@/lib/utils";

import { type Activity, type Frame, type TankTrend, activityOf, tankTrend } from "./frames";
import { MachinePicture, PART_X, type Part } from "./machine-picture";
import { PARTS } from "./parts";
import { type Chapter, type Shade, StageStrip } from "./stage-strip";
import { type Feed, useArrivingFrames } from "./use-arriving";

export type { Chapter, Shade } from "./stage-strip";

const ACTIVITY: Record<Activity, { label: string; text: string }> = {
  pumping: { label: "Pumping air", text: "Air flows through the separator and the dryer into the tank." },
  idling: { label: "Idling", text: "The motor runs, but the compressor is not pressing any air. The tank supplies the train." },
  off: { label: "Resting", text: "The compressor rests while the tank supplies the train." },
};
/** Said instead while it pumps and the pressure does not rise: an observation, not a diagnosis. */
const NOT_FILLING = "The compressor keeps pumping, but the pressure in the tank does not rise.";

const TREND: Record<TankTrend, { label: string; icon: LucideIcon; className: string }> = {
  filling: { label: "Filling", icon: ArrowUp, className: "text-air" },
  notFilling: { label: "Not filling", icon: Equal, className: "text-stage-foreground" },
  emptying: { label: "Emptying", icon: ArrowDown, className: "text-stage-muted" },
};

function Trend({ trend }: { trend: TankTrend | null }) {
  const { label, icon: Icon, className } = trend ? TREND[trend] : { label: null, icon: null, className: "" };
  return (
    <span className={cn("flex h-4 items-center gap-1 text-xs font-medium tracking-normal", className)}>
      {Icon ? <Icon className="size-3.5" strokeWidth={2.5} aria-hidden /> : null}
      {label}
    </span>
  );
}

function subscribeToMotion(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useReducedMotion() {
  return useSyncExternalStore(
    subscribeToMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

function Vital({
  label,
  value,
  unit,
  hot,
  className,
  children,
}: {
  label: string;
  value: string;
  unit?: string;
  hot?: boolean;
  className?: string;
  /** Under the value. */
  children?: ReactNode;
}) {
  return (
    <div className={className}>
      <dt className="text-xs text-stage-muted">{label}</dt>
      <dd
        className={cn(
          "display numeric text-xl leading-7 font-semibold whitespace-nowrap transition-colors duration-300 @3xl:text-2xl @3xl:leading-8",
          hot && "text-ember",
        )}
      >
        {value}
        {unit ? <span className="text-sm font-normal tracking-normal text-stage-muted"> {unit}</span> : null}
        {children}
      </dd>
    </div>
  );
}

/** So that a replay of a few readings does not stand still between them. */
const LONGEST_FRAME_MS = 500;
/** A loop holds its last moment this long before it starts over. */
const HOLD_MS = 2500;
/** While readings arrive, the picture stays this far behind the newest: then it never has to stop
 * and wait, although they arrive in handfuls. */
const CATCH_UP_MS = 2000;

export type Replay = {
  /** The frames being shown, and which of them is now. */
  frames: Frame[];
  index: number;
  /** Nothing plays and nobody chose a moment: the stage shows the one that matters. */
  atRest: boolean;
  /** At rest where readings arrive: the stage moves along with them. */
  following: boolean;
  playing: boolean;
  toggle: () => void;
  /** Goes to a dataset time (milliseconds) and stops there. */
  seek: (t: number) => void;
  /** Back to rest. */
  release: () => void;
};

type ReplayOptions = {
  autoPlay?: boolean;
  loop?: boolean;
  /** How long one pass takes, at most. */
  seconds?: number;
  /** The moment shown at rest; the last frame by default. */
  rest?: number;
  /** New frames keep coming at the end: at rest, follow them. */
  follow?: boolean;
};

/** The clock of a replay: which frame shows now, and how to move it. */
export function useReplay(
  current: Frame[],
  { autoPlay = false, loop = false, seconds = 16, rest, follow = false }: ReplayOptions = {},
): Replay {
  const reduced = useReducedMotion();
  // Whoever looks back keeps the hour they are looking at, while new readings go on arriving.
  const [held, setHeld] = useState<Frame[] | null>(null);
  const frames = held ?? current;
  const last = frames.length - 1;
  const [mode, setMode] = useState<"rest" | "auto" | "playing" | "paused">(autoPlay ? "auto" : "rest");
  // A dataset time, not an index: frames come and go while a page is open.
  const [moment, setMoment] = useState(frames[autoPlay ? 0 : last].t);
  // The exact position between two renders, and how fast it follows the newest reading.
  const clock = useRef({ t: moment, waited: 0, newest: moment, speed: 0 });

  const playing = mode === "playing" || (mode === "auto" && !reduced);
  const atRest = mode === "rest" || (mode === "auto" && reduced);
  const following = atRest && follow && !reduced;

  const indexAt = (t: number) => Math.max(0, frames.findLastIndex((f) => f.t <= t));
  const restIndex = rest === undefined ? last : indexAt(rest);
  const index = atRest && !following ? restIndex : indexAt(moment);

  function moveTo(t: number, within = frames) {
    clock.current.t = t;
    clock.current.waited = 0;
    setMoment(t);
    setHeld(follow ? within : null);
  }

  function release() {
    // The way to the newest reading starts here, also when nothing arrived in the meantime.
    clock.current.newest = 0;
    setMode("rest");
    setHeld(null);
  }

  function play(elapsed: number) {
    const now = clock.current;
    const step = indexAt(now.t);
    now.waited += elapsed;
    if (step >= last) {
      if (now.waited <= (loop ? HOLD_MS : 0)) return;
      if (loop) moveTo(frames[0].t);
      else release();
      return;
    }
    const perFrame = Math.min(LONGEST_FRAME_MS, (seconds * 1000) / frames.length);
    const steps = Math.floor(now.waited / perFrame);
    if (steps === 0) return;
    now.waited -= steps * perFrame;
    now.t = frames[Math.min(last, step + steps)].t;
    setMoment(now.t);
  }

  function catchUp(elapsed: number) {
    const now = clock.current;
    const newest = frames[last].t;
    if (newest !== now.newest) {
      now.newest = newest;
      now.speed = (newest - now.t) / CATCH_UP_MS;
    }
    if (now.t >= newest) return;
    const before = indexAt(now.t);
    now.t = Math.min(newest, now.t + now.speed * elapsed);
    if (indexAt(now.t) !== before) setMoment(now.t);
  }

  const tick = useEffectEvent((elapsed: number) => (playing ? play(elapsed) : catchUp(elapsed)));
  const running = playing || following;
  useEffect(() => {
    if (!running) return;
    let handle = 0;
    let before = performance.now();
    const frame = (now: number) => {
      // A frame is stamped with the time it began, which can lie just before the click that
      // started this: time must not run backwards then. And a tab that was hidden continues where
      // it was instead of jumping ahead.
      tick(Math.min(Math.max(now - before, 0), 250));
      before = now;
      handle = requestAnimationFrame(frame);
    };
    handle = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(handle);
  }, [running]);

  return {
    frames,
    index,
    atRest,
    following,
    playing,
    toggle() {
      if (playing) {
        setMode("paused");
        return;
      }
      const now = frames[index].t;
      const over = atRest || now >= current[current.length - 1].t;
      // On to the newest reading, with those that arrived in the meantime.
      moveTo(over ? current[0].t : now, current);
      setMode("playing");
    },
    seek(t) {
      const found = frames.findIndex((f) => f.t >= t);
      const end = found === -1 || found === last;
      moveTo(frames[end ? last : found].t);
      // The last frame is what the stage shows at rest, unless the page chose another moment.
      if (end && rest === undefined) release();
      else setMode("paused");
    },
    release,
  };
}

type StageProps = {
  /** Beyond these the value turns amber: February's normal range. */
  limits?: { oilHighC: number; tankLowBar: number } | null;
  chapters?: Chapter[];
  shade?: Shade[];
  playLabel?: string;
  /** Said while it plays, when there are no chapters: what is being shown. */
  playing?: string;
  /** An animation to look at, not a player: no button and no slider. Only the keyboard finds a way
   * to stop it, because whoever is disturbed by movement must be able to. */
  ambient?: boolean;
  /** Shown above the picture. */
  children?: ReactNode;
  className?: string;
};

/**
 * The compressor behind dark glass, replaying a stretch of stored readings by itself. With a feed
 * it follows the readings that arrive while the page is open.
 */
export function MachineStage({
  frames: stored,
  feed,
  autoPlay,
  loop,
  seconds,
  rest,
  ...stage
}: StageProps &
  Omit<ReplayOptions, "follow"> & {
    /** In time order; at least one. */
    frames: Frame[];
    feed?: Feed;
  }) {
  const { frames, receiving } = useArrivingFrames(stored, feed);
  const replay = useReplay(frames, { autoPlay, loop, seconds, rest, follow: receiving });
  const [part, setPart] = useState<Part | null>(null);
  return <StageView {...stage} receiving={receiving} replay={replay} part={part} onPart={setPart} />;
}

/**
 * The stage without its own state, for a page that shows more of the same moment. It moves only
 * while a replay plays (or while new readings arrive), so nothing looks live that is not.
 */
export function StageView({
  replay,
  part,
  onPart,
  note,
  limits,
  chapters = [],
  shade = [],
  receiving = false,
  playLabel = "Play",
  playing: playingText,
  ambient = false,
  children,
  className,
}: StageProps & {
  /** New readings are arriving. */
  receiving?: boolean;
  replay: Replay;
  /** The part that is pointed at. */
  part: Part | null;
  onPart: (part: Part | null) => void;
  /** Said under the picture instead of what the stage would say. */
  note?: string;
}) {
  const { frames, index, atRest, following, playing, toggle, seek, release } = replay;
  const live = receiving && atRest;
  const press = playing ? (ambient ? "Pause the animation" : "Pause the replay") : receiving ? "Continue the replay" : playLabel;
  const frame = frames[index];
  const activity = activityOf(frame);
  const trend = tankTrend(frames, index);
  const chapter = chapters.findLast((c) => c.t <= frame.t);
  const hot = {
    activity: chapter?.focus === "activity",
    oil: limits ? frame.oilC > limits.oilHighC : chapter?.focus === "oil",
    tank: limits ? frame.tankBar < limits.tankLowBar : chapter?.focus === "tank",
  };
  const doing = trend === "notFilling" ? NOT_FILLING : ACTIVITY[activity].text;
  const caption = note ?? (part ? PARTS[part].text : undefined) ?? chapter?.text ?? (playing ? playingText : doing);
  const vitals = (
    <>
      <Vital label="Compressor" value={ACTIVITY[activity].label} hot={hot.activity} className="@2xl:absolute @2xl:top-[4%] @2xl:left-[3%]" />
      <Vital label="Oil" value={fixed(frame.oilC, 0)} unit="°C" hot={hot.oil} className="@2xl:absolute @2xl:top-[-7%] @2xl:left-[29.5%]" />
      <Vital label="Air tank" value={fixed(frame.tankBar, 1)} unit="bar" hot={hot.tank} className="@2xl:absolute @2xl:top-[-7%] @2xl:left-[82%]">
        <Trend trend={trend} />
      </Vital>
    </>
  );

  const clock = (
    <div className="w-19 shrink-0">
      <p className="display numeric text-xl leading-6 font-semibold">{formatClock(frame.t)}</p>
      <p className="numeric text-xs text-stage-muted">{formatDay(frame.t)}</p>
    </div>
  );
  const strip = (
    <StageStrip
      // While following, the line ends where the picture is.
      frames={following ? frames.slice(0, index + 1) : frames}
      current={frame}
      chapters={chapters}
      shade={shade}
      valueText={`${formatDay(frame.t)}, ${formatClock(frame.t)}. ${ACTIVITY[activity].label}, oil ${fixed(frame.oilC, 0)} °C, air tank ${fixed(frame.tankBar, 1)} bar${trend ? `, ${TREND[trend].label.toLowerCase()}` : ""}.`}
      onSeek={ambient ? undefined : seek}
    />
  );

  return (
    <div className={cn("@container relative", className)}>
      {children}
      <div className="relative @2xl:pt-6">
        <div className="relative">
          <MachinePicture
            state={{
              load: frame.load,
              motorOn: activity !== "off",
              oilC: frame.oilC,
              tankBar: frame.tankBar,
              panelBar: frame.panelBar,
              towerTwo: frame.towerTwo,
              tankLow: hot.tank,
              trend,
            }}
            moving={playing || live}
            highlight={part}
          />
          {(ambient ? [] : (Object.keys(PARTS) as Part[])).map((name) => {
            const [left, top, width, height] = PARTS[name].box;
            return (
              <div
                key={name}
                aria-hidden
                className="absolute"
                style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}
                onPointerEnter={() => onPart(name)}
                onPointerLeave={() => onPart(null)}
              />
            );
          })}
        </div>
        <ul className="relative mt-1 hidden h-5 text-xs text-stage-muted @2xl:block" aria-hidden>
          {(Object.keys(PARTS) as Part[]).map((name) => (
            <li
              key={name}
              className={cn("absolute -translate-x-1/2 transition-colors", part === name && "text-stage-foreground")}
              style={{ left: `${PART_X[name]}%` }}
            >
              {PARTS[name].name}
            </li>
          ))}
        </ul>
        <dl className="mt-3 grid grid-cols-[1.4fr_1fr_1fr] gap-3 @2xl:pointer-events-none @2xl:absolute @2xl:inset-x-0 @2xl:top-6 @2xl:mt-0 @2xl:block @2xl:aspect-[1070/286]">
          {vitals}
        </dl>
      </div>

      {ambient ? (
        <>
          {/* Room for the longest sentence, so that nothing below moves when it changes. */}
          <div className="mt-4 flex min-h-15 items-start gap-4 @2xl:min-h-10 @2xl:items-center short:mt-2">
            {clock}
            <p className="text-sm text-pretty text-stage-foreground/90 @3xl:text-base">{caption}</p>
          </div>
          <div className="mt-4 short:mt-2">{strip}</div>
          <button
            type="button"
            onClick={toggle}
            className="sr-only rounded-full bg-stage-foreground text-xs font-medium text-stage outline-none focus-visible:not-sr-only focus-visible:absolute focus-visible:top-0 focus-visible:left-0 focus-visible:px-3 focus-visible:py-1.5 focus-visible:ring-3 focus-visible:ring-air/70"
          >
            {press}
          </button>
        </>
      ) : (
        <>
          <div className="mt-4 flex min-h-10 items-start justify-between gap-4 @2xl:min-h-7">
            <p className="text-sm text-pretty text-stage-foreground/90 @3xl:text-base">{caption}</p>
            {receiving && !atRest ? (
              <button
                type="button"
                onClick={release}
                className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-medium whitespace-nowrap transition-colors outline-none hover:bg-white/20 focus-visible:ring-3 focus-visible:ring-air/60"
              >
                Newest reading <ArrowRightToLine className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>

          <div className="mt-4 flex items-center gap-4">
            {live ? (
              // What arrives cannot be stopped, so there is no button: only the dot of "Receiving readings".
              <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full ring-1 ring-stage-line">
                <span className="size-2.5 animate-beat rounded-full bg-ok text-ok" />
              </span>
            ) : (
              <button
                type="button"
                onClick={toggle}
                aria-label={press}
                title={press}
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-stage-foreground text-stage transition-transform duration-150 outline-none hover:scale-105 focus-visible:ring-3 focus-visible:ring-air/70 active:scale-95"
              >
                {playing ? <Pause className="size-4.5 fill-current" aria-hidden /> : <Play className="ml-0.5 size-4.5 fill-current" aria-hidden />}
              </button>
            )}
            {clock}
            <div className="min-w-0 flex-1">{strip}</div>
          </div>
        </>
      )}
    </div>
  );
}
