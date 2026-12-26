"use client";

import { type ReactNode, useState } from "react";

import { formatUtc } from "@/components/timestamp";
import { cn } from "@/lib/utils";

import { formatValue } from "./format";
import { maxKey, minKey } from "./keys";
import type { Point, Series } from "./time-series-chart";

/**
 * Frame for a chart with a table view of the same numbers, so no value is reachable only
 * by hovering. The legend appears only when there is more than one series.
 */
export function ChartCard({
  title,
  unit,
  meta,
  series,
  data,
  digits = 1,
  note,
  band = false,
  children,
}: {
  title: string;
  unit: string;
  meta?: ReactNode;
  series: Series[];
  data: Point[];
  digits?: number;
  note?: ReactNode;
  /** The data holds each series' bucket minimum and maximum: the table shows them too. */
  band?: boolean;
  children: ReactNode;
}) {
  // Average, then minimum and maximum when present, per series.
  const columns = series.flatMap((s) =>
    band
      ? [
          { key: s.key, label: `${s.name} average` },
          { key: minKey(s.key), label: `${s.name} min` },
          { key: maxKey(s.key), label: `${s.name} max` },
        ]
      : [{ key: s.key, label: s.name }],
  );
  const [view, setView] = useState<"chart" | "table">("chart");

  return (
    <section className="rounded-md border bg-background" aria-label={title}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5">
        <div className="flex min-w-0 items-baseline gap-2">
          <h3 className="text-sm font-medium">{title}</h3>
          {unit ? <span className="text-xs text-muted-foreground">{unit}</span> : null}
        </div>
        {series.length > 1 ? (
          <ul className="flex items-center gap-3" aria-label="Legend">
            {series.map((s) => (
              <li key={s.key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />
                {s.name}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="ml-auto flex items-center gap-3">
          {meta}
          <div className="flex rounded-md border p-0.5" role="group" aria-label="View">
            {(["chart", "table"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  "h-6 rounded-sm px-2 text-xs capitalize transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                  view === v
                    ? "bg-accent font-medium text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </header>

      {view === "chart" ? (
        <div className="px-2 pt-3 pb-2">{children}</div>
      ) : (
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-subtle text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="h-8 px-4 text-left font-medium">Time (UTC)</th>
                {columns.map((c) => (
                  <th key={c.key} className="h-8 px-4 text-right font-medium">
                    {c.label}
                    {unit ? ` (${unit})` : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.t} className="border-b last:border-0">
                  <td className="numeric h-8 px-4 text-meta text-muted-foreground">
                    {formatUtc(new Date(p.t))}
                  </td>
                  {columns.map((c) => {
                    const v = p[c.key];
                    return (
                      <td key={c.key} className="numeric h-8 px-4 text-right text-meta">
                        {v === null || v === undefined ? (
                          <span className="text-muted-foreground">No data</span>
                        ) : (
                          formatValue(v, digits)
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {note ? <p className="border-t px-4 py-2 text-xs text-muted-foreground">{note}</p> : null}
    </section>
  );
}
