/** Round tick values: 8, 9, 10 rather than 7.4, 8.4, 9.5. */
export function niceScale(min: number, max: number, count = 4) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { domain: [0, 1] as [number, number], ticks: [0, 1], digits: 0 };
  // A reading a hair below zero (sensor offset, about -0.03 bar) should not add a whole step
  // below the axis. The chart still shows it, just under the zero line.
  if (min < 0 && max > 0 && -min < (max - min) * 0.02) min = 0;
  // Values that are equal apart from floating-point noise (an average of 63.4s can come back
  // as 63.400000000000006) count as one value; otherwise the step would be too small to add.
  if (max - min <= Math.max(Math.abs(min), Math.abs(max), 1) * 1e-9) {
    min -= 1;
    max += 1;
  }
  const rough = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const residual = rough / magnitude;
  const step = (residual > 5 ? 10 : residual > 2 ? 5 : residual > 1 ? 2 : 1) * magnitude;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  // Counted, not accumulated, so the loop always ends.
  const steps = Math.round((hi - lo) / step);
  for (let i = 0; i <= steps; i++) ticks.push(Number((lo + i * step).toFixed(10)));
  const digits = Math.max(0, -Math.floor(Math.log10(step)));
  return { domain: [lo, hi] as [number, number], ticks, digits };
}

const MINUTE = 60_000;
const INTERVALS = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080].map((m) => m * MINUTE);

/** Time ticks on round UTC boundaries (06:30, 07:00 ...), at most `max` of them. */
export function timeTicks(start: number, end: number, max = 7): number[] {
  const interval = INTERVALS.find((i) => (end - start) / i <= max) ?? INTERVALS[INTERVALS.length - 1];
  const ticks: number[] = [];
  for (let t = Math.ceil(start / interval) * interval; t <= end; t += interval) ticks.push(t);
  return ticks;
}
