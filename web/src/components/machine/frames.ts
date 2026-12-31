import type { LatestReading, SeriesResponse } from "@/lib/types";

/** One moment of a replay: the averages of one time bucket. */
export type Frame = {
  /** Dataset time, in milliseconds. */
  t: number;
  /** Share of the bucket the compressor ran under load, 0 to 1. */
  load: number;
  /** Share of the bucket the second drying tower was in use, 0 to 1. */
  towerTwo: number;
  motorA: number;
  oilC: number;
  tankBar: number;
  panelBar: number;
  /** No readings between the frame before and this one. */
  afterGap?: boolean;
  /** Every sensor, for pages that list them all. */
  all?: Sample;
};

/** The averages of the analog readings, and the share of time each signal was active. */
export type Sample = { readings: Record<string, number>; signals: Record<string, number> };

/** Below this current the motor is off (OFF_CURRENT_A in the backend). */
const MOTOR_OFF_A = 1;

export type Activity = "pumping" | "idling" | "off";

export function activityOf(frame: Frame): Activity {
  if (frame.load >= 0.5) return "pumping";
  return frame.motorA >= MOTOR_OFF_A ? "idling" : "off";
}

/** What the tank's pressure does, told from the readings before. */
export type TankTrend = "filling" | "notFilling" | "emptying";

const LOOK_BACK_MS = 6 * 60_000;
/** Only after this long can pumping without a rise in pressure be told from a start. */
const SETTLED_MIN = 3;
/** A healthy fill is several times faster than this. */
const FILLING_BAR_PER_MIN = 0.1;
/** Wider frames average whole fills away. */
const WIDEST_FRAME_MS = 3 * 60_000;

/** Null when nothing can be said, for example while the pressure stands still at rest. */
export function tankTrend(frames: Frame[], index: number): TankTrend | null {
  const now = frames[index];
  if (index > 0 && !now.afterGap && now.t - frames[index - 1].t > WIDEST_FRAME_MS) return null;
  const pumping = now.load >= 0.5;
  // Back to where this stretch of pumping, or of rest, began.
  let first = index;
  while (first > 0 && !frames[first].afterGap) {
    const before = frames[first - 1];
    if (before.load >= 0.5 !== pumping || now.t - before.t > LOOK_BACK_MS) break;
    first--;
  }
  const minutes = (now.t - frames[first].t) / 60_000;
  const change = now.tankBar - frames[first].tankBar;
  if (!pumping) return change <= -0.02 ? "emptying" : null;
  if (minutes >= SETTLED_MIN) return change >= FILLING_BAR_PER_MIN * minutes ? "filling" : "notFilling";
  // It has just started. Where the frames begin in the middle of it, wait and see.
  return first > 0 && !frames[first].afterGap ? "filling" : null;
}

/** Every value of one reading, in the shape of a bucket's averages. */
export function sampleOf({ readings, signals }: LatestReading): Sample {
  return { readings, signals: Object.fromEntries(Object.entries(signals).map(([key, on]) => [key, on ? 1 : 0])) };
}

/** A single reading as a frame. */
export function frameOf(reading: LatestReading, afterGap: boolean): Frame {
  const { readings, signals } = reading;
  return {
    t: Date.parse(reading.event_time),
    load: signals.dv_electric ? 1 : 0,
    towerTwo: signals.towers ? 1 : 0,
    motorA: readings.motor_current_a,
    oilC: readings.oil_temperature_c,
    tankBar: readings.reservoirs_bar,
    panelBar: readings.tp3_bar,
    afterGap,
    all: sampleOf(reading),
  };
}

/** The buckets that hold readings; empty ones only mark a gap. */
export function framesFrom(series: SeriesResponse, { all = false } = {}): Frame[] {
  const frames: Frame[] = [];
  let gap = false;
  for (const { time, readings, signals } of series.buckets) {
    if (!readings || !signals) {
      gap = frames.length > 0;
      continue;
    }
    frames.push({
      t: Date.parse(time),
      load: signals.dv_electric,
      towerTwo: signals.towers,
      motorA: readings.motor_current_a.avg,
      oilC: readings.oil_temperature_c.avg,
      tankBar: readings.reservoirs_bar.avg,
      panelBar: readings.tp3_bar.avg,
      afterGap: gap,
      all: all
        ? { readings: Object.fromEntries(Object.entries(readings).map(([key, { avg }]) => [key, avg])), signals }
        : undefined,
    });
    gap = false;
  }
  return frames;
}
