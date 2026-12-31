import { History } from "lucide-react";

import { cn } from "@/lib/utils";

/** On every screen: the data is a replay of a public dataset, not live equipment. */
export function ReplayNotice({ short = false, className }: { short?: boolean; className?: string }) {
  return (
    <p role="note" className={cn("flex items-start gap-2 text-xs text-muted-foreground", className)}>
      <History className="mt-px size-3.5 shrink-0" aria-hidden />
      {short ? "Replayed data. Not live equipment." : "Replayed historical data (MetroPT-3). Not live equipment."}
    </p>
  );
}
