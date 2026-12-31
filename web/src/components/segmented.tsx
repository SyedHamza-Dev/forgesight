"use client";

import type { LucideIcon } from "lucide-react";
import { useId } from "react";

import { cn } from "@/lib/utils";

/**
 * One choice out of a few, all visible. Buttons, not radio inputs: arrow keys would otherwise
 * choose (and, where a choice is saved at once, save) every option on the way.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  options: Record<T, { label: string; icon?: LucideIcon }>;
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="space-y-2">
      <p id={id} className="text-sm font-medium">
        {label}
      </p>
      <div className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-1">
        {(Object.keys(options) as T[]).map((key) => {
          const { label: text, icon: Icon } = options[key];
          const chosen = key === value;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={chosen}
              disabled={disabled}
              onClick={() => (chosen ? undefined : onChange(key))}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-md px-3 text-meta whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-60",
                chosen
                  ? "bg-card font-medium text-foreground shadow-xs ring-1 ring-border"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {Icon ? <Icon className="size-3.5" aria-hidden /> : null}
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
