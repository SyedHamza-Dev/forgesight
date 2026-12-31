import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * Whether readings are arriving. Based on when data reached ForgeSight, not on dataset time.
 * The dot beats only while they do.
 */
export function FeedStatus({
  lastReceivedAt,
  stale,
  glass = false,
}: {
  lastReceivedAt: string | null;
  stale: boolean;
  /** On the dark stage. */
  glass?: boolean;
}) {
  const receiving = lastReceivedAt !== null && !stale;
  return (
    <Badge variant={receiving ? "ok" : "neutral"} className={cn("gap-1.5", glass && "bg-white/10 text-stage-foreground")}>
      <span
        aria-hidden
        className={cn(
          "size-1.5 rounded-full",
          receiving ? "animate-beat bg-ok text-ok" : lastReceivedAt ? "bg-current opacity-60" : "ring-1 ring-current",
        )}
      />
      {receiving ? "Receiving readings" : lastReceivedAt ? "No new readings" : "No data yet"}
    </Badge>
  );
}
