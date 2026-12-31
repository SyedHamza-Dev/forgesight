import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** A second level inside a fold, for what only a few readers need. */
export function InnerFold({ title, summary, children }: { title: string; summary?: ReactNode; children: ReactNode }) {
  return (
    <details className="group/inner rounded-xl border">
      <summary className="flex list-none items-center gap-4 rounded-xl px-4 py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="block font-medium">{title}</span>
          {summary ? <span className="block text-meta text-muted-foreground">{summary}</span> : null}
        </span>
        <ChevronDown
          className="size-4.5 shrink-0 text-muted-foreground transition-transform duration-200 group-open/inner:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="space-y-5 border-t p-4">{children}</div>
    </details>
  );
}

/** Detail for those who want it: closed by default, and the summary already says the point. */
export function Fold({
  title,
  summary,
  children,
  className,
  label,
}: {
  title: string;
  summary?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Names the region, when it differs from the title. */
  label?: string;
}) {
  return (
    <section aria-label={label ?? title} className={cn("panel", className)}>
      <details className="group">
        <summary className="flex list-none items-center gap-4 rounded-xl px-5 py-4 outline-none sm:px-6 focus-visible:ring-3 focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1 space-y-0.5">
            <span className="block font-medium">{title}</span>
            {summary ? <span className="block text-meta text-muted-foreground">{summary}</span> : null}
          </span>
          <ChevronDown className="size-4.5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-5 border-t px-5 py-5 sm:px-6">{children}</div>
      </details>
    </section>
  );
}
