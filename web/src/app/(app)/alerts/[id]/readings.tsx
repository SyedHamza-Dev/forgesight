import type { ReactNode } from "react";

import { ChartCard } from "@/components/charts/chart-card";
import { type Band, TimeSeriesChart } from "@/components/charts/time-series-chart";
import { RangeVerdict } from "@/components/range-gauge";
import { type Measured, measured } from "@/lib/alerts";
import { MOTOR_CURRENT, type Measurement, OIL_TEMPERATURE, PRESSURES } from "@/lib/sensors";
import type { AlertDetail, SeriesResponse } from "@/lib/types";

import { PRESSURE_SERIES, duration, toPoints } from "../../machines/[id]/trends";

const RESERVOIRS = PRESSURES.find((p) => p.key === "reservoirs_bar")!;

/** "Never" only when every reading says so, not when the share rounds to it. */
function motorSentence(share: number): string {
  if (share === 1) return "Never switched off during the alert.";
  if (share === 0) return "Off during the alert.";
  return `Running for ${Math.min(99, Math.max(1, Math.round(share * 100)))}% of the alert.`;
}

/** As the sentence shows it, so that both round alike. */
const limitOf = (m: Measured | undefined) => (m?.limit ? Number(m.limit.shown) : undefined);

/** Each chart says first what to see in it: what code measured during the alert, against February. */
export function Readings({ alert, series, bands }: { alert: AlertDetail; series: SeriesResponse; bands: Band[] }) {
  const data = toPoints(series);
  const bucket = duration(series.bucket_seconds);
  const facts = alert.facts && measured(alert.facts);
  const oil = facts?.find((m) => m.key === "oil");
  const tank = facts?.find((m) => m.key === "tank");
  const extreme = (word: string, m: Measured | undefined) =>
    m ? (
      <>
        {word} {m.shown} {m.unit}. <RangeVerdict measured={m} />.
      </>
    ) : null;
  const charts: { title: string; m: Measurement; lead: ReactNode; limit?: number; fromZero: boolean }[] = [
    { title: "Air in the tank", m: RESERVOIRS, lead: extreme("Down to", tank), limit: limitOf(tank), fromZero: true },
    { title: "Motor", m: MOTOR_CURRENT, lead: alert.facts ? motorSentence(alert.facts.motor_on_share) : null, fromZero: true },
    { title: "Oil temperature", m: OIL_TEMPERATURE, lead: extreme("Up to", oil), limit: limitOf(oil), fromZero: false },
  ];
  return (
    <div className="grid items-start gap-4 xl:grid-cols-3">
      {charts.map(({ title, m, lead, limit, fromZero }) => {
        const lines = [{ key: m.key, name: title === "Motor" ? m.label : title, color: "var(--series-1)" }];
        return (
          <ChartCard key={m.key} title={title} unit={m.unit} lead={lead} series={lines} data={data} digits={m.digits} band>
            <TimeSeriesChart
              data={data}
              series={lines}
              unit={m.unit}
              digits={m.digits}
              height={170}
              domain={fromZero ? [0, "auto"] : undefined}
              threshold={limit === undefined ? undefined : { value: limit, label: "February's limit" }}
              band
              bands={bands}
              syncId="alert"
              label={`${lines[0].name} in ${m.unit} around the alert, average and range per ${bucket}.`}
            />
          </ChartCard>
        );
      })}
    </div>
  );
}

/** For engineers: whether the compressor builds up pressure, beside what arrives in the tank. */
export function PressureChart({ series, bands }: { series: SeriesResponse; bands: Band[] }) {
  const data = toPoints(series);
  const bucket = duration(series.bucket_seconds);
  return (
    <ChartCard
      title="Pressure at the compressor and in the tank"
      unit="bar"
      series={PRESSURE_SERIES}
      data={data}
      digits={2}
      note={`Averages per ${bucket}. The compressor's pressure is near zero while it does not pump.`}
    >
      <TimeSeriesChart
        data={data}
        series={PRESSURE_SERIES}
        unit="bar"
        digits={2}
        height={170}
        bands={bands}
        syncId="alert"
        label={`Compressor (TP2) and air tank (reservoirs) pressure in bar around the alert, average per ${bucket}.`}
      />
    </ChartCard>
  );
}
