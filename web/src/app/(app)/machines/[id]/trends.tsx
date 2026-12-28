import Link from "next/link";

import { ChartCard } from "@/components/charts/chart-card";
import { maxKey, minKey } from "@/components/charts/keys";
import { type Point, type Series, TimeSeriesChart } from "@/components/charts/time-series-chart";
import { formatUtc } from "@/components/timestamp";
import { MOTOR_CURRENT, OIL_TEMPERATURE, type Measurement } from "@/lib/sensors";
import type { SeriesResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Spans of dataset time, ending at the latest reading of the replay run. */
export const RANGES = {
  "6h": { hours: 6, label: "6 hours" },
  "24h": { hours: 24, label: "1 day" },
  "7d": { hours: 168, label: "7 days" },
} as const;
export type RangeKey = keyof typeof RANGES;

export function parseRange(value: string | string[] | undefined): RangeKey {
  return typeof value === "string" && value in RANGES ? (value as RangeKey) : "24h";
}

export const PRESSURE_SERIES: Series[] = [
  { key: "tp2_bar", name: "TP2 (compressor)", color: "var(--series-1)" },
  { key: "reservoirs_bar", name: "Reservoirs", color: "var(--series-2)" },
];

export function toPoints(series: SeriesResponse): Point[] {
  return series.buckets.map((bucket) => {
    const point: Point = { t: Date.parse(bucket.time) };
    for (const [key, stats] of Object.entries(bucket.readings ?? {})) {
      point[key] = stats.avg;
      point[minKey(key)] = stats.min;
      point[maxKey(key)] = stats.max;
    }
    return point;
  });
}

export function duration(seconds: number): string {
  if (seconds < 120) return `${seconds} s`;
  if (seconds < 7200) return `${Math.round(seconds / 60)} min`;
  return `${Math.round(seconds / 3600)} h`;
}

const GAP_NOTE = "Breaks in a line are periods with no readings, for example while the train was parked.";

function SingleChart({
  measurement,
  data,
  bucket,
  period,
}: {
  measurement: Measurement;
  data: Point[];
  bucket: string;
  period: string;
}) {
  const series: Series[] = [{ key: measurement.key, name: measurement.label, color: "var(--series-1)" }];
  return (
    <ChartCard
      title={measurement.label}
      unit={measurement.unit}
      series={series}
      data={data}
      digits={measurement.digits}
      band
      note={`Line: average per ${bucket}. Shaded: lowest to highest reading. ${GAP_NOTE}`}
    >
      <TimeSeriesChart
        data={data}
        series={series}
        unit={measurement.unit}
        digits={measurement.digits}
        band
        syncId="machine"
        label={`${measurement.label} in ${measurement.unit}, average and range per ${bucket}, ${period}.`}
      />
    </ChartCard>
  );
}

export function Trends({
  machineId,
  series,
  range,
}: {
  machineId: string;
  series: SeriesResponse;
  range: RangeKey;
}) {
  const data = toPoints(series);
  const bucket = duration(series.bucket_seconds);
  const period = `${formatUtc(series.start, { seconds: false })} to ${formatUtc(series.end, { seconds: false })}`;

  return (
    <section className="space-y-3" aria-label="Trends">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold">Trends</h2>
          <p className="text-xs text-muted-foreground">
            Dataset time <span className="numeric">{period}</span>, one point per {bucket}.
          </p>
        </div>
        <nav aria-label="Time range" className="flex rounded-md border p-0.5">
          {(Object.keys(RANGES) as RangeKey[]).map((key) => (
            <Link
              key={key}
              href={`/machines/${encodeURIComponent(machineId)}?range=${key}`}
              scroll={false}
              aria-current={key === range ? "page" : undefined}
              className={cn(
                "h-7 rounded-sm px-2.5 text-xs leading-7 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                key === range
                  ? "bg-accent font-medium text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {RANGES[key].label}
            </Link>
          ))}
        </nav>
      </div>

      <ChartCard
        title="Pressure"
        unit="bar"
        series={PRESSURE_SERIES}
        data={data}
        digits={2}
        note={`Average per ${bucket}. ${GAP_NOTE}`}
      >
        <TimeSeriesChart
          data={data}
          series={PRESSURE_SERIES}
          unit="bar"
          digits={2}
          syncId="machine"
          label={`Compressor (TP2) and reservoir pressure in bar, average per ${bucket}, ${period}.`}
        />
      </ChartCard>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <SingleChart measurement={MOTOR_CURRENT} data={data} bucket={bucket} period={period} />
        <SingleChart measurement={OIL_TEMPERATURE} data={data} bucket={bucket} period={period} />
      </div>
    </section>
  );
}
