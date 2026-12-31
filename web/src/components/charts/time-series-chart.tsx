"use client";

import { useSyncExternalStore } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ChartTooltip } from "./chart-tooltip";
import { formatTick, formatValue } from "./format";
import { maxKey, minKey } from "./keys";
import { niceScale, timeTicks } from "./scale";

export type Point = { t: number } & Record<string, number | null>;

export type Series = { key: string; name: string; color: string };

export type Band = {
  from: number;
  to: number;
  label: string;
  /** "alert": unusual readings, amber as everywhere; "reported": a failure the operator reported. */
  tone: "alert" | "reported";
};

const BAND_FILL = { alert: "var(--warning)", reported: "var(--foreground)" } as const;
const BAND_OPACITY = { alert: 0.14, reported: 0.06 } as const;

const noop = () => () => {};
/** False while rendering on the server, true in the browser. */
function useInBrowser() {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}

const TICK = { fontSize: 11, fill: "var(--muted-foreground)" };

/**
 * One y-axis, one unit. Missing readings stay missing: the line breaks instead of
 * drawing a value nobody measured.
 */
export function TimeSeriesChart({
  data,
  series,
  unit,
  digits = 1,
  height = 200,
  domain,
  threshold,
  bands = [],
  syncId,
  showXAxis = true,
  band = false,
  label,
}: {
  data: Point[];
  series: Series[];
  unit: string;
  digits?: number;
  height?: number;
  domain?: [number | "auto", number | "auto"];
  threshold?: { value: number; label: string };
  bands?: Band[];
  syncId?: string;
  showXAxis?: boolean;
  /** Shade each series' minimum to maximum (from `minKey` and `maxKey`) behind its line. */
  band?: boolean;
  /** Accessible summary of what the chart shows. */
  label: string;
}) {
  const inBrowser = useInBrowser();
  const start = data[0]?.t ?? 0;
  const end = data[data.length - 1]?.t ?? 0;
  const keys = series.flatMap((s) => (band ? [s.key, minKey(s.key), maxKey(s.key)] : [s.key]));
  const values = data.flatMap((p) => keys.map((k) => p[k])).filter((v): v is number => v !== null && v !== undefined);
  // The threshold stays inside the axis, even when every value is far from it.
  if (threshold && values.length) values.push(threshold.value);
  const [low = "auto", high = "auto"] = domain ?? [];
  const y = niceScale(low === "auto" ? Math.min(...values) : low, high === "auto" ? Math.max(...values) : high);
  const bandAt = (t: number) => bands.filter((b) => t >= b.from && t <= b.to).map((b) => b.label);

  return (
    <div className="numeric">
      <div role="img" aria-label={label}>
        {/* Recharts builds a store with random IDs, so the chart is drawn in the browser only.
          The placeholder keeps the same height, so nothing moves when it appears. */}
        {!inBrowser ? (
          <div style={{ height }} />
        ) : (
          <ComposedChart
            data={data}
            responsive
            style={{ width: "100%", height }}
            margin={{ top: 8, right: 18, bottom: showXAxis ? 0 : 6, left: 0 }}
            syncId={syncId}
          >
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={[start, end]}
              ticks={timeTicks(start, end)}
              interval={0}
              tickFormatter={(t: number) => formatTick(t, end - start)}
              tick={TICK}
              tickLine={false}
              axisLine={{ stroke: "var(--chart-axis)" }}
              hide={!showXAxis}
              height={showXAxis ? 24 : 0}
            />
            <YAxis
              width={48}
              domain={y.domain}
              ticks={y.ticks}
              interval={0}
              tickFormatter={(v: number) => formatValue(v, y.digits)}
              tick={TICK}
              tickLine={false}
              axisLine={false}
            />
            {bands.map((band) => (
              <ReferenceArea
                key={`${band.tone}-${band.from}`}
                x1={band.from}
                x2={band.to}
                fill={BAND_FILL[band.tone]}
                fillOpacity={BAND_OPACITY[band.tone]}
                stroke="none"
              />
            ))}
            {threshold ? (
              <ReferenceLine
                y={threshold.value}
                stroke="var(--muted-foreground)"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
            ) : null}
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: "var(--border-strong)", strokeWidth: 1 }}
              content={({ active, label: time }) =>
                active && typeof time === "number" ? (
                  <ChartTooltip
                    time={time}
                    unit={unit}
                    digits={digits}
                    rows={series.map((s) => {
                      const point = data.find((p) => p.t === time);
                      const low = point?.[minKey(s.key)];
                      const high = point?.[maxKey(s.key)];
                      return {
                        name: s.name,
                        color: s.color,
                        value: point?.[s.key] ?? null,
                        range: band && typeof low === "number" && typeof high === "number" ? [low, high] : undefined,
                      };
                    })}
                    within={bandAt(time)}
                  />
                ) : null
              }
            />
            {band
              ? series.map((s) => (
                  <Area
                    key={`${s.key}-band`}
                    type="linear"
                    dataKey={(p: Point) => {
                      const low = p[minKey(s.key)];
                      const high = p[maxKey(s.key)];
                      return low === null || high === null ? null : [low, high];
                    }}
                    name={`${s.name} range`}
                    stroke="none"
                    fill={s.color}
                    fillOpacity={0.16}
                    activeDot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))
              : null}
            {series.map((s) => (
              <Line
                key={s.key}
                type="linear"
                dataKey={s.key}
                name={s.name}
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                dot={false}
                activeDot={{ r: 4, fill: s.color, stroke: "var(--card)", strokeWidth: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
          </ComposedChart>
        )}
      </div>
      {series.length > 1 || bands.length || threshold ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-2 pl-3 text-xs text-muted-foreground" aria-label="Legend">
          {series.length > 1
            ? series.map((s) => (
                <li key={s.key} className="flex items-center gap-1.5">
                  <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />
                  {s.name}
                </li>
              ))
            : null}
          {threshold ? (
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="w-3.5 border-t-2 border-dashed border-muted-foreground" />
              {threshold.label} {formatValue(threshold.value, digits)}
            </li>
          ) : null}
          {[...new Map(bands.map((b) => [b.label, b])).values()].map((b) => (
            <li key={b.label} className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-2.5 rounded-xs ring-1 ring-inset ring-border-strong"
                style={{
                  background: `color-mix(in oklch, ${BAND_FILL[b.tone]} ${BAND_OPACITY[b.tone] * 300}%, transparent)`,
                }}
              />
              {b.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
