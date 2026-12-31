"use client";

import { ChartLine, Table2 } from "lucide-react";
import { type ReactNode, useState } from "react";

import { formatUtc } from "@/components/timestamp";
import { cn } from "@/lib/utils";

import { formatValue } from "./format";
import { maxKey, minKey } from "./keys";
import type { Point, Series } from "./time-series-chart";

/** Frame for a chart with a table view of the same numbers, so no value is reachable only by hovering. */
export function ChartCard({
  title,
  unit,
  meta,
  lead,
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
  /** What to see in the chart, before it. */
  lead?: ReactNode;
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
    <section className="panel min-w-0" aria-label={title}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 pr-3 pl-5">
        <div className="flex min-w-0 items-baseline gap-2">
          <h3 className="font-medium">{title}</h3>
          {unit ? <span className="text-xs text-muted-foreground">{unit}</span> : null}
        </div>
        <div className="ml-auto flex items-center gap-3">
          {meta}
          <div className="flex gap-0.5" role="group" aria-label="View">
            {(["chart", "table"] as const).map((v) => {
              const Icon = v === "chart" ? ChartLine : Table2;
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  aria-label={v === "chart" ? "Chart" : "Table"}
                  title={v === "chart" ? "Chart" : "Table"}
                  onClick={() => setView(v)}
                  className={cn(
                    "flex size-7 items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                    view === v ? "bg-muted text-foreground" : "text-muted-foreground/70 hover:text-foreground",
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                </button>
              );
            })}
          </div>
        </div>
      </header>
      {/* Two lines in a row of three, so the charts stand level. */}
      {lead ? <p className="px-5 pb-3 text-meta text-pretty xl:min-h-13">{lead}</p> : null}

      {view === "chart" ? (
        <div className="px-2 pb-3">{children}</div>
      ) : (
        <div className="max-h-64 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="h-8 px-5 text-left font-medium">Time (UTC)</th>
                {columns.map((c) => (
                  <th key={c.key} className="h-8 px-5 text-right font-medium">
                    {c.label}
                    {unit ? ` (${unit})` : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.t} className="border-b last:border-0">
                  <td className="numeric h-8 px-5 text-meta whitespace-nowrap text-muted-foreground">
                    {formatUtc(new Date(p.t))}
                  </td>
                  {columns.map((c) => {
                    const v = p[c.key];
                    return (
                      <td key={c.key} className="numeric h-8 px-5 text-right text-meta whitespace-nowrap">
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
      {note ? <p className="px-5 pb-4 text-xs text-pretty text-muted-foreground">{note}</p> : null}
    </section>
  );
}
