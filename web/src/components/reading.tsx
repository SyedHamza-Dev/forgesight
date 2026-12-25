import { cn } from "@/lib/utils";

/** One sensor value with its unit. Units are never optional. */
export function Reading({
  label,
  value,
  unit,
  digits = 1,
  className,
}: {
  label: string;
  value: number | null;
  unit: string;
  digits?: number;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="flex items-baseline gap-1">
        <span className="numeric text-xl font-medium">
          {value === null ? "—" : value.toFixed(digits)}
        </span>
        <span className="text-meta text-muted-foreground">{unit}</span>
      </p>
    </div>
  );
}
