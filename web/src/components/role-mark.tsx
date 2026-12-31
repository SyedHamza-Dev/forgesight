import { Eye, type LucideIcon, ShieldCheck, Wrench } from "lucide-react";

import type { Role } from "@/lib/types";
import { cn } from "@/lib/utils";

export const ROLE_OPTIONS: Record<Role, { label: string; icon: LucideIcon }> = {
  operator: { label: "Operator", icon: Eye },
  engineer: { label: "Engineer", icon: Wrench },
  admin: { label: "Admin", icon: ShieldCheck },
};

export function RoleMark({ role, className }: { role: Role; className?: string }) {
  const { label, icon: Icon } = ROLE_OPTIONS[role];
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <Icon className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.8} aria-hidden />
      {label}
    </span>
  );
}

/** The person's first letter, for a face beside their name. */
export function Initial({ name, muted = false, className }: { name: string; muted?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-medium",
        muted ? "bg-muted text-muted-foreground" : "bg-brand-subtle text-brand-text",
        className,
      )}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
