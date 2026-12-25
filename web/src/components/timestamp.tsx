import { cn } from "@/lib/utils";

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-25 14:39:42 UTC". Always UTC, so server and browser render the same text. */
export function formatUtc(value: string | Date, { seconds = true } = {}): string {
  const d = typeof value === "string" ? new Date(value) : value;
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return `${date} ${time}${seconds ? `:${pad(d.getUTCSeconds())}` : ""} UTC`;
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
