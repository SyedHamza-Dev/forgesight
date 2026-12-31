import { Badge } from "@/components/ui/badge";
import { TICKET_PRIORITY, TICKET_STATUS } from "@/lib/tickets";
import type { TicketPriority, TicketStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const { label, tone, icon: Icon } = TICKET_STATUS[status];
  return (
    <Badge variant={tone}>
      <Icon aria-hidden /> {label}
    </Badge>
  );
}

/** Bars that fill with the priority; high stands out in amber. */
export function TicketPriorityMark({ priority, className }: { priority: TicketPriority; className?: string }) {
  const { label, icon: Icon } = TICKET_PRIORITY[priority];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-meta whitespace-nowrap",
        priority === "high" ? "font-medium text-warning-text" : "text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-4" strokeWidth={2.25} aria-hidden /> {label} priority
    </span>
  );
}
