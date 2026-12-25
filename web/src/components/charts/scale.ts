/** Round tick values: 8, 9, 10 rather than 7.4, 8.4, 9.5. */
export function niceScale(min: number, max: number, count = 4) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { domain: [0, 1] as [number, number], ticks: [0, 1], digits: 0 };
  if (min === max) {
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
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(10)));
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
