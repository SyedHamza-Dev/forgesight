const pad = (n: number) => String(n).padStart(2, "0");

/** Axis tick in UTC: time of day for short ranges, month and day for longer ones. */
export function formatTick(ms: number, spanMs: number): string {
  const d = new Date(ms);
  if (spanMs <= 2 * 24 * 3600 * 1000) return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return `${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })} ${d.getUTCDate()}`;
}

export function formatValue(value: number, digits: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
