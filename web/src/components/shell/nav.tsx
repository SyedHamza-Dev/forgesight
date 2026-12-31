import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function NavSection({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div>
      {label ? <p className="px-3 pb-1.5 text-xs text-muted-foreground">{label}</p> : null}
      <ul className="space-y-0.5">{children}</ul>
    </div>
  );
}

export function NavItem({
  href,
  icon: Icon,
  label,
  active = false,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  active?: boolean;
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
          active
            ? "bg-card font-medium text-foreground shadow-sm ring-1 ring-border"
            : "text-muted-foreground hover:bg-accent hover:text-foreground",
        )}
      >
        <Icon
          strokeWidth={active ? 2.1 : 1.8}
          className={cn("size-4.5 shrink-0 transition-colors", active ? "text-brand" : "text-muted-foreground group-hover:text-foreground")}
          aria-hidden
        />
        {label}
      </Link>
    </li>
  );
}
