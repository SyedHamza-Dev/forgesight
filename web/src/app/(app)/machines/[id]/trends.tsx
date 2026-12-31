import { ChartCard } from "@/components/charts/chart-card";
import { maxKey, minKey } from "@/components/charts/keys";
import { type Band, type Point, type Series, TimeSeriesChart } from "@/components/charts/time-series-chart";
import { FilterLinks } from "@/components/filter-links";
import { Section } from "@/components/page-header";
import { MOTOR_CURRENT, OIL_TEMPERATURE } from "@/lib/sensors";
import type { SeriesResponse } from "@/lib/types";

/** Spans of dataset time, ending at the latest reading of the replay run. */
export const RANGES = {
  "6h": { hours: 6, label: "6 hours" },
  "24h": { hours: 24, label: "1 day" },
  "7d": { hours: 168, label: "7 days" },
} as const;
export type RangeKey = keyof typeof RANGES;

export function parseRange(value: string | string[] | undefined): RangeKey {
  return typeof value === "string" && Object.hasOwn(RANGES, value) ? (value as RangeKey) : "24h";
}

export const PRESSURE_SERIES: Series[] = [
  { key: "tp2_bar", name: "Compressor (TP2)", color: "var(--series-1)" },
  { key: "reservoirs_bar", name: "Air tank (reservoirs)", color: "var(--series-2)" },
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

/** The three curves that tell the machine's story, with the alerts of the same time shaded. */
export function Trends({
  machineId,
  series,
  range,
  bands,
}: {
  machineId: string;
  series: SeriesResponse;
  range: RangeKey;
  bands: Band[];
}) {
  const data = toPoints(series);
  const bucket = duration(series.bucket_seconds);
  const span = `${RANGES[range].label} up to the newest reading`;

  return (
    <Section
      title="Trends"
      description={`One point per ${bucket}: the line is the average, the shading runs from the lowest to the highest reading. A break in a line means no readings.`}
      actions={
        <FilterLinks
          label="Time range"
          items={(Object.keys(RANGES) as RangeKey[]).map((key) => ({
            label: RANGES[key].label,
            href: `/machines/${encodeURIComponent(machineId)}?range=${key}`,
            current: key === range,
          }))}
          keepScroll
        />
      }
    >
      <ChartCard title="Pressure" unit="bar" series={PRESSURE_SERIES} data={data} digits={2}>
        <TimeSeriesChart
          data={data}
          series={PRESSURE_SERIES}
          unit="bar"
          digits={2}
          height={220}
          bands={bands}
          syncId="machine"
          label={`Compressor (TP2) and air tank (reservoirs) pressure in bar, average per ${bucket}, ${span}.`}
        />
      </ChartCard>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {[MOTOR_CURRENT, OIL_TEMPERATURE].map((m) => {
          const lines: Series[] = [{ key: m.key, name: m.label, color: "var(--series-1)" }];
          return (
            <ChartCard key={m.key} title={m.label} unit={m.unit} series={lines} data={data} digits={m.digits} band>
              <TimeSeriesChart
                data={data}
                series={lines}
                unit={m.unit}
                digits={m.digits}
                height={180}
                band
                bands={bands}
                syncId="machine"
                label={`${m.label} in ${m.unit}, average and range per ${bucket}, ${span}.`}
              />
            </ChartCard>
          );
        })}
      </div>
    </Section>
  );
}
