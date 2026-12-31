import { formatUtc } from "@/components/timestamp";

import { formatValue } from "./format";

export type TooltipRow = {
  name: string;
  value: number | null;
  color: string;
  /** Lowest and highest reading in the bucket, when the value is an average. */
  range?: [number, number];
};

/** Values lead, names follow. A short line key carries series identity. */
export function ChartTooltip({
  time,
  rows,
  unit,
  digits,
  within = [],
}: {
  time: number;
  rows: TooltipRow[];
  unit: string;
  digits: number;
  /** Labels of shaded windows that contain this time. */
  within?: string[];
}) {
  return (
    <div className="min-w-44 rounded-lg bg-popover px-3.5 py-2.5 text-popover-foreground shadow-md ring-1 ring-border">
      <p className="numeric pb-1.5 text-xs text-muted-foreground">{formatUtc(new Date(time))}</p>
      <ul className="space-y-1">
        {rows.map((row) => (
          <li key={row.name} className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: row.color }} />
            {row.value === null ? (
              <span className="text-sm text-muted-foreground">No data (gap)</span>
            ) : (
              <span className="numeric text-sm font-medium">
                {formatValue(row.value, digits)}
                {unit ? <span className="ml-1 text-xs font-normal text-muted-foreground">{unit}</span> : null}
                {row.range ? (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {formatValue(row.range[0], digits)} to {formatValue(row.range[1], digits)}
                  </span>
                ) : null}
              </span>
            )}
            <span className="ml-auto pl-3 text-xs text-muted-foreground">{row.name}</span>
          </li>
        ))}
      </ul>
      {within.length ? (
        <p className="mt-1.5 border-t pt-1.5 text-xs text-muted-foreground">Within: {within.join(", ")}</p>
      ) : null}
    </div>
  );
}
