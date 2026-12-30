/** Labels for tickets (docs/plans/m5.md, step 5.6). */

import type { TicketPriority, TicketStatus } from "@/lib/types";

export const TICKET_STATUS: Record<TicketStatus, { label: string; tone: "warning" | "info" | "ok" | "neutral" }> = {
  open: { label: "Open", tone: "warning" },
  in_progress: { label: "In progress", tone: "info" },
  done: { label: "Done", tone: "ok" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const TICKET_PRIORITY: Record<TicketPriority, { label: string; tone: "neutral" | "warning" | "critical" }> = {
  low: { label: "Low", tone: "neutral" },
  medium: { label: "Medium", tone: "warning" },
  high: { label: "High", tone: "critical" },
};
