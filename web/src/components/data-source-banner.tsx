import { History } from "lucide-react";

/** Shown on every screen: the data is a replay of a public dataset, not live equipment. */
export function DataSourceBanner() {
  return (
    <div
      role="note"
      className="sticky top-0 z-40 flex h-8 shrink-0 items-center justify-center gap-2 border-b bg-subtle px-4 text-meta text-muted-foreground"
    >
      <History className="size-3.5 shrink-0 text-brand-text" aria-hidden />
      <span className="truncate">
        Replayed historical data (MetroPT-3). Not live equipment.
      </span>
    </div>
  );
}
