import Link from "next/link";

import { cn } from "@/lib/utils";

/** A row of links that filter a list; the current one is marked. */
export function FilterLinks({
  label,
  items,
}: {
  label: string;
  items: { label: string; href: string; current: boolean }[];
}) {
  return (
    <nav aria-label={label} className="flex w-fit rounded-md border p-0.5">
      {items.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          aria-current={item.current ? "page" : undefined}
          className={cn(
            "h-7 rounded-sm px-2.5 text-xs leading-7 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
            item.current ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
