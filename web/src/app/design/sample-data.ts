/**
 * Synthetic shapes for the design page only. Not MetroPT-3 data and not model output.
 * Seeded, so the server and browser draw the same picture.
 */
import type { Band, Point } from "@/components/charts/time-series-chart";
import type { TimelineLane } from "@/components/charts/event-timeline";

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MINUTE = 60_000;
const START = Date.UTC(2020, 0, 6, 6, 0);
const POINTS = 240;
const GAP = [150, 168] as const; // minutes with no readings
const FAULT_FROM = 182; // the shape changes here

const at = (minute: number) => START + minute * MINUTE;

function build() {
  const r = random(7);
  const noise = (size: number) => (r() - 0.5) * size;
  const points: Point[] = [];
  let pressure = 9.2;
  let loading = false;

  for (let m = 0; m < POINTS; m++) {
    const fault = m >= FAULT_FROM;
    // Load until the upper limit, then drain; drains faster once the "fault" begins.
    if (pressure >= 10) loading = false;
    if (pressure <= (fault ? 7.6 : 8.4)) loading = true;
    pressure += loading ? 0.3 : fault ? -0.17 : -0.11;

    const inGap = m >= GAP[0] && m < GAP[1];
    const score = fault ? Math.min(0.97, 0.62 + (m - FAULT_FROM) * 0.012) : 0.22 + noise(0.18);
    points.push({
      t: at(m),
      pressure: inGap ? null : pressure + noise(0.06),
      tp3: inGap ? null : pressure - 0.35 + noise(0.06),
      current: inGap ? null : (loading ? 5.1 : 0.4) + noise(0.25),
      oil: inGap ? null : 57 + m * 0.02 + (fault ? (m - FAULT_FROM) * 0.06 : 0) + noise(0.5),
      score: inGap ? null : score,
    });
  }
  return points;
}

export const SAMPLE_SERIES = build();

export const SAMPLE_BANDS: Band[] = [
  { from: at(196), to: at(226), label: "Alert (sample)", tone: "alert" },
  { from: at(212), to: at(239), label: "Reported failure (sample)", tone: "reported" },
];

const DAY = 24 * 3600 * 1000;
const T0 = Date.UTC(2020, 1, 1);
const day = (d: number, h = 0) => T0 + d * DAY + h * 3600 * 1000;

export const TIMELINE = {
  start: T0,
  end: Date.UTC(2020, 7, 31),
  ticks: [1, 2, 3, 4, 5, 6, 7].map((month) => ({
    t: Date.UTC(2020, month, 1),
    label: new Date(Date.UTC(2020, month, 1)).toLocaleString("en-GB", { month: "short", timeZone: "UTC" }),
  })),
  lanes: [
    {
      name: "Alerts",
      tone: "alert",
      events: [
        { from: day(23), to: day(23, 9), label: "Alert (sample)" },
        { from: day(76), to: day(77, 4), label: "Alert (sample)" },
        { from: day(124), to: day(126), label: "Alert (sample)" },
        { from: day(161), to: day(161, 20), label: "Alert (sample)" },
      ],
    },
    {
      name: "Reported failures",
      tone: "reported",
      events: [
        { from: day(77), to: day(78), label: "Reported failure (sample)" },
        { from: day(125), to: day(127, 12), label: "Reported failure (sample)" },
      ],
    },
    {
      name: "Data gaps",
      tone: "gap",
      events: [
        { from: day(40), to: day(44), label: "No readings (sample)" },
        { from: day(140), to: day(141, 12), label: "No readings (sample)" },
      ],
    },
  ] satisfies TimelineLane[],
};
