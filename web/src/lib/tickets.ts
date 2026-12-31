/** Labels for tickets (docs/plans/m5.md, step 5.6). */

import {
  Circle,
  CircleCheck,
  CircleDotDashed,
  CircleSlash,
  type LucideIcon,
  SignalHigh,
  SignalLow,
  SignalMedium,
} from "lucide-react";

import type { TicketPriority, TicketStatus } from "@/lib/types";

export const TICKET_STATUS: Record<
  TicketStatus,
  { label: string; tone: "brand" | "neutral" | "ok"; icon: LucideIcon }
> = {
  open: { label: "Open", tone: "neutral", icon: Circle },
  in_progress: { label: "In progress", tone: "brand", icon: CircleDotDashed },
  done: { label: "Done", tone: "ok", icon: CircleCheck },
  cancelled: { label: "Cancelled", tone: "neutral", icon: CircleSlash },
};

export const TICKET_PRIORITY: Record<TicketPriority, { label: string; icon: LucideIcon }> = {
  low: { label: "Low", icon: SignalLow },
  medium: { label: "Medium", icon: SignalMedium },
  high: { label: "High", icon: SignalHigh },
};
