import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { formatClock, formatDay, formatUtc } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { DETECTORS, STATUS, UNUSUAL, formatDuration, unusualTitle } from "@/lib/alerts";
import type { AlertDetail, AlertStatus, AlertSummary, Unusual } from "@/lib/types";
import { cn } from "@/lib/utils";

export function AlertStatusBadge({
  status,
  review,
  className,
}: {
  status: AlertStatus;
  /** Given, the badge also says who set the status and when. */
  review?: AlertDetail["review"];
  className?: string;
}) {
  const { label, tone, icon: Icon } = STATUS[status];
  const [by, at] =
    status === "resolved"
      ? [review?.resolved_by, review?.resolved_at]
      : status === "acknowledged"
        ? [review?.acknowledged_by, review?.acknowledged_at]
        : [];
  return (
    <Badge variant={tone} className={cn("max-w-full", className)} title={at ? formatUtc(at) : undefined}>
      <Icon aria-hidden />
      <span className="truncate">
        {label}
        {at ? `${by ? ` by ${by}` : ""}, ${formatDay(at)}` : null}
      </span>
    </Badge>
  );
}

/** Three fixed places, lit where something was unusual, so a list can be scanned by shape. */
export function UnusualMarks({ unusual }: { unusual: Unusual[] | null }) {
  return (
    <span className="flex gap-1" aria-hidden>
      {(Object.keys(UNUSUAL) as Unusual[]).map((name) => {
        const Icon = UNUSUAL[name].icon;
        return (
          <span
            key={name}
            className={cn(
              "flex size-7 items-center justify-center rounded-md",
              unusual?.includes(name) ? "bg-warning-subtle text-warning-text" : "bg-muted text-muted-foreground/40",
            )}
          >
            <Icon className="size-4" strokeWidth={1.9} />
          </span>
        );
      })}
    </span>
  );
}

/** A short list of alerts, each a link: what was unusual, when, for how long, who noticed. */
export function AlertItems({ alerts, label }: { alerts: AlertSummary[]; label: string }) {
  return (
    <ul aria-label={label} className="divide-y">
      {alerts.map((alert) => (
        <li key={alert.id}>
          <Link
            href={`/alerts/${alert.id}`}
            className="group flex items-center gap-3 px-5 py-3 transition-colors outline-none hover:bg-subtle focus-visible:bg-subtle focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{unusualTitle(alert.unusual)}</span>
              <span className="numeric block truncate text-xs text-muted-foreground">
                {formatDay(alert.started_at, { year: false })}, {formatClock(alert.started_at)} for{" "}
                {formatDuration(alert.started_at, alert.ended_at)}. {DETECTORS[alert.detector].label}
              </span>
            </span>
            <ChevronRight
              className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
