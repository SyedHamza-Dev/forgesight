import Link from "next/link";

import { cn } from "@/lib/utils";

/** A row of links that filter a list; the current one is marked. */
export function FilterLinks({
  label,
  items,
  keepScroll = false,
}: {
  label: string;
  items: { label: string; href: string; current: boolean; count?: number }[];
  /** For a filter in the middle of a page. */
  keepScroll?: boolean;
}) {
  return (
    <nav aria-label={label} className="flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-lg bg-muted p-1">
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          scroll={!keepScroll}
          aria-current={item.current ? "page" : undefined}
          className={cn(
            "h-7 rounded-md px-3 text-meta leading-7 whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
            item.current ? "bg-card font-medium text-foreground shadow-xs ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item.label}{" "}
          {item.count === undefined ? null : (
            <span className="numeric ml-0.5 text-xs font-normal text-muted-foreground">{item.count}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}
