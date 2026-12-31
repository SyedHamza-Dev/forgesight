import { cn } from "@/lib/utils";

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-25 14:39:42 UTC". Always UTC, so server and browser render the same text. */
export function formatUtc(value: string | Date, { seconds = true } = {}): string {
  const d = typeof value === "string" ? new Date(value) : value;
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return `${date} ${time}${seconds ? `:${pad(d.getUTCSeconds())}` : ""} UTC`;
}

/** "14:32", UTC. */
export function formatClock(value: string | number): string {
  const d = new Date(value);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "15 Jul 2020", UTC. */
export function formatDay(value: string | number, { year = true } = {}): string {
  const d = new Date(value);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year ? ` ${d.getUTCFullYear()}` : ""}`;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "July 2020", UTC. */
export function formatMonth(value: string | number): string {
  const d = new Date(value);
  return `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function Timestamp({
  value,
  seconds,
  className,
}: {
  value: string;
  seconds?: boolean;
  className?: string;
}) {
  return (
    <time dateTime={value} className={cn("numeric text-meta", className)}>
      {formatUtc(value, { seconds })}
    </time>
  );
}

/** "15 Jul 2020, 14:32" for reading; the exact time in UTC is one hover away. */
export function When({ value, className }: { value: string; className?: string }) {
  return (
    <time dateTime={value} title={formatUtc(value)} className={cn("numeric whitespace-nowrap", className)}>
      {formatDay(value)}, {formatClock(value)}
    </time>
  );
}
