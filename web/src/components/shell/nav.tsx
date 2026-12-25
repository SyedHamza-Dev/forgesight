import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function NavSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">{label}</p>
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
          "flex h-8 items-center gap-2 rounded-md px-2 text-sm transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
          active
            ? "bg-background font-medium text-foreground shadow-xs ring-1 ring-border"
            : "text-muted-foreground hover:bg-accent hover:text-foreground",
        )}
      >
        <Icon
          className={cn("size-4 shrink-0", active ? "text-brand-text" : "text-muted-foreground")}
          aria-hidden
        />
        {label}
      </Link>
    </li>
  );
}
